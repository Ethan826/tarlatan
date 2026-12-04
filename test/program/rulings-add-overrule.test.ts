// `ruling add`, `overrule` and the re-review through the Program (v0.2.0
// design, "Commands and events", "Closing after overrules", "Briefs";
// dogfood-6b), over the handoff harness with a real worktree: ids count
// every ruling, the overrule's ruling quotes the finding and the note,
// every brief kind lists the rulings with their marks, the recorded
// brief hash covers them, `overrule` appends its two events in one
// batch, a re-review's batch I and brief (after an implement and after a
// correction), and an overrule that stands after its ruling is
// superseded.

// `ruling add`, `overrule` and the re-review through the Program (v0.2.0
// design, "Commands and events", "Closing after overrules", "Briefs";
// dogfood-6b), over the handoff harness with a real worktree: ids count
// every ruling, the overrule's ruling quotes the finding and the note,
// every brief kind lists the rulings with their marks, the recorded
// brief hash covers them, `overrule` appends its two events in one
// batch, and an overrule that stands after its ruling is superseded. The
// re-review is in rulings-review-again.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import {
  BriefRecorded,
  FindingOverruled,
  RulingAdded,
  SessionClosed,
} from "../../src/domain/events.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterImplement,
  corrected,
  eventsWhere,
  finished,
  implemented,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened, refusedFor } from "./session-steps.ts"
import { id, ruling, overruled, lastWhere } from "./rulings-fixtures.ts"

/** The text of every brief recorded so far, in log order. */
const briefTexts = (harness: Harness) =>
  Effect.map(
    eventsWhere(harness, Schema.is(BriefRecorded)),
    Arr.map((brief) => readFileSync(brief.briefPath, "utf8")),
  )

/** The summaries of the two-findings review's F2 and F1. */
const summaryF2 = "The greeting lacks a name."

const idsCountEveryRuling = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const review = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    const note = "A name is not asked for.\nSee the task."
    const first = yield* ruling(harness, "Keep the greeting short.")
    harness.trace.length = 0
    const over = yield* overruled(harness, "F2", note)
    const appends = Arr.filter(harness.trace, (entry) => entry.kind === "log")
    expect(appends).toMatchObject([logBatch("RulingAdded", "FindingOverruled")])
    const third = yield* ruling(harness, "Use a period.")
    expect([first.rulingId, over.rulingId, third.rulingId]).toEqual([
      id(1),
      id(2),
      id(3),
    ])
    const sessionId = yield* sessionIdOf(harness)
    expect(over).toEqual(
      new FindingOverruled({
        sessionId,
        reviewOpId: review.opId,
        findingId: "F2",
        rulingId: id(2),
        note,
      }),
    )
    const events = yield* eventsOf(harness)
    expect(Arr.takeRight(events, 4)).toEqual([
      first,
      new RulingAdded({
        sessionId,
        rulingId: id(2),
        text:
          `Finding F2 of review ${review.opId} is overruled: ${note} (the ` +
          `finding: ${summaryF2})`,
        supersedes: Option.none(),
      }),
      over,
      third,
    ])
  })

const everyBriefListsRulings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* ruling(harness, "Greet the world.")
    yield* implemented(harness)
    yield* ruling(harness, "Greet Ada.", Option.some(1))
    yield* reviewed(harness)
    yield* corrected(harness)
    const [implement, review, correct] = yield* briefTexts(harness)
    expect(implement).toContain(
      "## Owner rulings\n\nR1: Greet the world.\n\n## What to do",
    )
    const both =
      "## Owner rulings\n\nR1 (superseded by R2): Greet the world.\n\nR2 " +
      "(supersedes R1): Greet Ada.\n\n"
    expect(review).toContain(`${both}A ruling settles its point.`)
    expect(correct).toContain(`${both}## Findings to address`)
  })

/**
 * The `briefSha256` of the implement brief, in a fresh session, after
 * `ruling add` when `withRuling`.
 */
const implementSha = (withRuling: boolean) =>
  withHarness({}, (harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      if (withRuling) yield* ruling(harness, "Greet the world.")
      yield* implemented(harness, claudeSuccess)
      expect(harness.gitCalls).toEqual([])
      return (yield* lastWhere(harness, Schema.is(BriefRecorded))).briefSha256
    }),
  )

const hashCoversRulings = Effect.gen(function* () {
  const before = yield* implementSha(false)
  expect(yield* implementSha(false)).toBe(before)
  expect(yield* implementSha(true)).not.toBe(before)
})

const overruleStandsAfterSupersession = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
    yield* overruled(harness, "F2", "A name is not asked for.")
    yield* ruling(
      harness,
      "F1 is overruled because the task allows either.",
      Option.some(1),
    )
    yield* refusedFor(harness, overruled(harness, "F1", "Again."), [
      "FindingOverruledAlready",
    ])
    expect((yield* finished(harness)).how).toBe(CloseKinds.Finished)
    expect(
      Arr.length(yield* eventsWhere(harness, Schema.is(SessionClosed))),
    ).toBe(1)
  })

describe("ruling add and overrule through the Program", () => {
  it.effect(
    "number rulings R1, R2, R3 across ruling add, overrule, ruling add, " +
      "and quote the finding exactly",
    () => withHarness({ repository: true }, idsCountEveryRuling),
    repositoryHarnessMillis,
  )
  it.effect(
    "every brief kind lists every ruling, the superseded one marked in " +
      "every later brief",
    () => withHarness({ repository: true }, everyBriefListsRulings),
    repositoryHarnessMillis,
  )
  it.effect(
    "the recorded brief hash differs once a ruling is added",
    () => hashCoversRulings,
  )
  it.effect(
    "superseding an overrule's ruling leaves the finding overruled, and " +
      "close --finished allowed",
    () => withHarness({ repository: true }, overruleStandsAfterSupersession),
    repositoryHarnessMillis,
  )
})
