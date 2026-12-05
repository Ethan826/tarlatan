// `status` shows the open session's costs over the history dogfood-20's
// task prescribes (owner ruling 6; finding F8 of review mxapq7tl-1e2s79),
// read through the Program from the log: an earlier session, closed, whose
// implement recorded $9, then an open session of implement (Claude, $2,
// Opus output 10), review (Codex, input 100), correction 1 (Claude, ended
// by the owner with `step-ended`, no cost record), review (Codex,
// `NoCostReported`) and correction 2 (Claude, no dollars, Opus output 5).
// The first three attempts and both sessions are real commands. The
// owner-ended correction leaves the session `Interrupted`, from which no
// command launches another review, so the last two attempts are appended
// as the log would hold them, each built from the real correction's intent.
// A status that selected attempts from the closed session, dropped the
// owner-ended one, counted Codex as missing dollars or summed across
// clients fails here. The review snapshots the worktree and runs git
// against its revision, so the history runs over a real disposable
// repository with that harness's budget (finding F1 of review
// mxaqjb88-1zh5br); a made-up worktree stopped it at the review.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { StepEndedByOwner } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { NoCostReported, StepCostRecorded } from "../../src/domain/step-cost.ts"
import { CostUnrecorded } from "../../src/domain/step-cost-totals.ts"
import { closeSession, stepEnded } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { implemented, reviewed } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, open, opened } from "./session-steps.ts"
import {
  claude,
  claudeBytes,
  codexBytes,
  codexHundred,
  entry,
  incompleteCorrection,
  loggedAttempt,
  noTokens,
  publishRaw,
} from "./status-costs-history-fixtures.ts"

/** An earlier session whose implement recorded $9 and Opus output 100. */
const earlierSession = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    publishRaw(harness, claudeBytes(9, 100))
    const earlier = yield* implemented(harness, claudeSuccess)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    return earlier
  })

/** The ids of the two attempts appended after the owner-ended correction. */
const review2 = OpId.make("op-review-2")
const correction2 = OpId.make("op-correction-2")

const prescribedHistory = (harness: Harness) =>
  Effect.gen(function* () {
    const earlier = yield* earlierSession(harness)
    yield* open(harness)
    publishRaw(harness, claudeBytes(2, 10))
    const implement = yield* implemented(harness, claudeSuccess, true)
    publishRaw(harness, codexBytes(100))
    const review = yield* reviewed(harness)
    const correction = yield* incompleteCorrection(harness)
    yield* stepEnded(harness.context, {
      opId: correction.opId,
      grantId: correction.grantId,
    })
    yield* append(harness, [
      ...loggedAttempt(correction, {
        opId: review2,
        role: Roles.Reviewer,
        client: Clients.Codex,
        outcome: new ChangesRequested(),
        cost: new NoCostReported(),
      }),
      ...loggedAttempt(correction, {
        opId: correction2,
        role: Roles.Corrector,
        client: Clients.Claude,
        outcome: new Success(),
        cost: claude(Option.none(), 5),
      }),
    ])
    const events = yield* eventsOf(harness)
    expect(
      Arr.map(Arr.filter(events, Schema.is(StepCostRecorded)), (record) => [
        record.opId,
        record.reported,
      ]),
    ).toEqual([
      [earlier.opId, claude(Option.some(9), 100)],
      [implement.opId, claude(Option.some(2), 10)],
      [review.opId, codexHundred],
      [review2, new NoCostReported()],
      [correction2, claude(Option.none(), 5)],
    ])
    expect(
      Arr.map(
        Arr.filter(events, Schema.is(StepEndedByOwner)),
        (ended) => ended.opId,
      ),
    ).toEqual([correction.opId])
    const costs = (yield* status(harness.status)).costs
    expect(costs.attempts).toEqual([
      entry(implement.opId, Roles.Implementer, claude(Option.some(2), 10)),
      entry(review.opId, Roles.Reviewer, codexHundred),
      entry(correction.opId, Roles.Corrector, new CostUnrecorded()),
      entry(review2, Roles.Reviewer, new NoCostReported()),
      entry(correction2, Roles.Corrector, claude(Option.none(), 5)),
    ])
    expect(costs.totals[Clients.Claude]).toEqual({
      attempts: 3,
      reported: 2,
      withoutDollars: 1,
      unreported: 0,
      unrecorded: 1,
      dollars: { sum: 2, from: 1 },
      byModel: {
        Opus: {
          inputTokens: Option.none(),
          cacheReadInputTokens: Option.none(),
          cacheCreationInputTokens: Option.none(),
          outputTokens: Option.some({ sum: 15, from: 2 }),
          thinkingTokens: Option.none(),
          costUSD: Option.none(),
        },
      },
    })
    expect(costs.totals[Clients.Codex]).toEqual({
      attempts: 2,
      reported: 1,
      unreported: 1,
      unrecorded: 0,
      tokens: {
        ...noTokens,
        input_tokens: Option.some({ sum: 100, from: 1 }),
      },
    })
  })

describe("status's costs over the prescribed history (dogfood-20)", () => {
  it.effect(
    "lists the open session's five attempts and totals each client apart, " +
      "the earlier session counted nowhere",
    () => withHarness({ repository: true }, prescribedHistory),
    repositoryHarnessMillis,
  )
})
