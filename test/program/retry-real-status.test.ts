// `retry` over a real repository: `status` shows a held retry of a correction
// after a grant, with the line and the limit.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  Finished,
  Intended,
  ProjectLogError,
  StepRetried,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { OnCurrentLine, Unfinished } from "../../src/domain/session-line.ts"
import { stepEnded } from "../../src/program/session.ts"
import { grantRounds } from "../../src/program/rounds.ts"
import { status } from "../../src/program/status.ts"
import { afterFindings, corrected, correctorEdit } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith } from "./session-steps.ts"
import { retried, failAppendOf } from "./retry-fixtures.ts"

/** The correction limit after one round granted: the default two plus one. */
const grantedLimit = 3

/**
 * The `index`th `Intended` of the log, from 0; the test fails when there is
 * none.
 */
const intentAt = (events: ReadonlyArray<ProjectEvent>, index: number) =>
  Effect.fromOption(Arr.get(Arr.filter(events, Schema.is(Intended)), index))

/**
 * Status over a held retry of a correction after a grant (task review
 * finding F4): the correction's parent is the review, the review's the
 * implementation, the position is the review, one correction is counted
 * and the limit is the default raised by the grant. A report that showed
 * root attempts, no corrections or the default limit fails here.
 */
const statusShowsAHeldCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* grantRounds(harness.context, { count: 1, note: "One more round." })
    failAppendOf(harness, Schema.is(Finished))
    expect(
      Exit.isFailure(
        yield* Effect.exit(corrected(harness, correctorEdit, { waive: true })),
      ),
    ).toBe(true)
    harness.inject.appendFails = Option.none()
    const launched = yield* eventsOf(harness)
    const implementation = yield* intentAt(launched, 0)
    const reviewIntent = yield* intentAt(launched, 1)
    const correction = yield* intentAt(launched, 2)
    expect(correction.step.role).toBe(Roles.Corrector)
    yield* stepEnded(harness.context, {
      opId: correction.opId,
      grantId: correction.grantId,
    })
    failAppendOf(harness, Schema.is(StepRetried))
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(ProjectLogError))
    harness.inject.appendFails = Option.none()
    const shown = yield* status(harness.status)
    expect(shown.line).toEqual(
      Option.some({
        position: Option.some(reviewIntent.opId),
        attempts: [
          {
            opId: implementation.opId,
            parent: Option.none(),
            standing: new OnCurrentLine(),
          },
          {
            opId: reviewIntent.opId,
            parent: Option.some(implementation.opId),
            standing: new OnCurrentLine(),
          },
          {
            opId: correction.opId,
            parent: Option.some(reviewIntent.opId),
            standing: new Unfinished(),
          },
        ],
        corrections: 1,
        limit: grantedLimit,
      }),
    )
    expect(
      Option.getOrUndefined(
        Option.map(shown.heldRestore, (held) => held.request),
      ),
    ).toMatchObject({
      _tag: "RetryRequested",
      endedOpId: correction.opId,
    })
    expect(Option.flatMap(shown.heldRestore, (held) => held.last)).toEqual(
      Option.none(),
    )
  })

describe("retry over a real repository", () => {
  it.effect(
    "status shows a held retry of a correction after a grant: its " +
      "parent, one correction counted and the raised limit",
    () => withHarness({ repository: true }, statusShowsAHeldCorrection),
    repositoryHarnessMillis,
  )
})
