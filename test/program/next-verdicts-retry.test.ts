// Every verdict `next` reports is the command's own, phases included
// (dogfood-27 owner ruling R9, superseding dogfood-14's ruling 2), after
// an owner-ended attempt: `retry` with and without a kept start.
// Split from next-verdicts.test.ts; its full header is in
// next-verdicts-holds.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  Finished,
  Intended,
  ProjectLogError,
  StepEndedByOwner,
} from "../../src/domain/events.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { NextAllowed, NextRefused } from "../../src/domain/next.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Retry } from "../../src/domain/session-commands.ts"
import { implement } from "../../src/program/implement.ts"
import { keptStartOf } from "../../src/program/retry.ts"
import { stepEnded } from "../../src/program/session.ts"
import { statusObserved } from "../../src/program/status.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, opened, tranche } from "./session-steps.ts"
import { verdictsAreAllowed } from "./next-verdicts-fixtures.ts"
import { verdictOf } from "./next-verdicts-steps.ts"

/**
 * Opens a session and runs `implement` with batch F failing, so the
 * attempt stays incomplete with its start tree kept, then the owner's
 * `step-ended`: the session is interrupted with a start to retry.
 */
const endedImplement = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    expect(
      Exit.isFailure(
        yield* Effect.exit(implement(harness.context, { waive: false })),
      ),
    ).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
  })

/**
 * After an owner-ended attempt whose start was kept: `retry` is allowed, as
 * `allowed` says.
 */
const retryKeptStartRead = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const observed = yield* statusObserved(harness.status)
    expect(
      Option.isSome(keptStartOf(observed.events, observed.report.state)),
    ).toBe(true)
    yield* verdictsAreAllowed(harness, harness.status)
    expect(yield* verdictOf(harness, harness.status, Schema.is(Retry))).toEqual(
      Option.some(new NextAllowed()),
    )
  })

/**
 * After an owner-ended attempt whose start was never kept: `retry` is refused
 * with `NoKeptStart` alone.
 */
const retryWithoutKeptStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = OpId.make("op-old")
    const grantId = GrantId.make("g-old")
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role: Roles.Implementer, round: 0 },
        baseRevision: harness.base,
        grantId,
        client: Clients.Claude,
        waiverId: Option.none(),
      }),
      new StepEndedByOwner({ opId, grantId, endedAt: 1 }),
    ])
    const observed = yield* statusObserved(harness.status)
    expect(keptStartOf(observed.events, observed.report.state)).toEqual(
      Option.none(),
    )
    yield* verdictsAreAllowed(harness, harness.status)
    expect(yield* verdictOf(harness, harness.status, Schema.is(Retry))).toEqual(
      Option.some(new NextRefused({ refusals: ["NoKeptStart"] })),
    )
  })

describe("next's verdicts are the command's, phases included", () => {
  it.effect(
    "after an owner-ended attempt with its start kept: retry allowed",
    () => withHarness({}, retryKeptStartRead),
  )
  it.effect(
    "after an owner-ended attempt without a kept start: retry refused with " +
      "NoKeptStart",
    () => withHarness({}, retryWithoutKeptStart),
  )
})
