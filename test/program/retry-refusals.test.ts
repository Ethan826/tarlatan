// `retry` refusals over a scripted restorer: a pre-check refusal, outside
// Interrupted, without `--attest`, with a failing worktree check or with no
// kept start tree.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Intended, StepEndedByOwner } from "../../src/domain/events.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { RestoreRefused } from "../../src/domain/restore.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Clients } from "../../src/domain/clients.ts"
import { retry } from "../../src/program/retry.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import { RetryRefused } from "../../src/program/session-errors.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  append,
  failsWith,
  opened,
  refusedFor,
  tranche,
} from "./session-steps.ts"
import { retried, endedImplement, failureOf } from "./retry-fixtures.ts"

const precheckRefusesScripted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const refusal = new RestoreRefused({
      paths: ["build.log"],
      why: "an ignored file collides with the target",
    })
    harness.restorerScript.precheck = Option.some(refusal)
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(RetryRefused))
    expect(failureOf(exit)).toMatchObject({ _tag: "RetryRefused", refusal })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
    ])
  })

const refusedOutsideInterrupted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* refusedFor(harness, retried(harness), ["WrongState"])
    expect(harness.restorerCalls).toEqual([])
  })

const refusedWithoutAttest = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    yield* refusedFor(harness, retried(harness, false), ["NotAttested"])
  })

const refusedWithFailingCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const failing = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        checkWorktree: () =>
          Effect.fail(new WorktreeUnready({ reason: "not locked" })),
      },
    }
    yield* refusedFor(
      harness,
      retry(failing, { note: "again", attest: true }),
      ["WorktreeCheckFailed"],
    )
    expect(harness.restorerCalls).toEqual([])
  })

const refusedWithNoKeptStart = (harness: Harness) =>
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
    yield* refusedFor(harness, retried(harness), ["NoKeptStart"])
  })

describe("retry over a scripted restorer", () => {
  it.effect("a pre-check refusal appends nothing and runs no restore", () =>
    withHarness({}, precheckRefusesScripted),
  )
  it.effect("is refused outside Interrupted", () =>
    withHarness({}, refusedOutsideInterrupted),
  )
  it.effect("is refused without --attest", () =>
    withHarness({}, refusedWithoutAttest),
  )
  it.effect("is refused when the worktree check fails", () =>
    withHarness({}, refusedWithFailingCheck),
  )
  it.effect(
    "is refused with NoKeptStart for an attempt whose start tree was not kept",
    () => withHarness({}, refusedWithNoKeptStart),
  )
})
