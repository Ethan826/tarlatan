// `review` again after an overrule, through Program: it runs on the reviewed
// tree and keeps the round (after an implement and after a correction), is
// refused before an overrule, and briefs the superseded overrule ruling.
// Split from rulings.test.ts; its full header is in
// rulings-add-overrule.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  BriefRecorded,
  HandoffApproved,
  Intended,
  ReviewChecked,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { attestedReview } from "./handoff-commands.ts"
import {
  afterImplement,
  corrected,
  eventsWhere,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"
import { ruling, overruled, lastWhere } from "./rulings-fixtures.ts"

/** The text of the brief recorded for attempt `opId`. */
const briefOf = (harness: Harness, opId: string) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
    Effect.fromOption(
      Option.map(
        Arr.findFirst(briefs, (brief) => brief.opId === opId),
        (brief) => readFileSync(brief.briefPath, "utf8"),
      ),
    ),
  )

const summaryF1 = "The task asks for a period at the end."

const reReviewRuns = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    const reviewedTree = (yield* lastWhere(harness, Schema.is(SnapshotTaken)))
      .tree
    yield* overruled(harness, "F1", "The period is optional.")
    harness.trace.length = 0
    const second = yield* reviewed(harness, codexReviewClean)
    expect(second.outcome).toEqual(new Success())
    const batchI = Arr.findFirst(
      harness.trace,
      (entry) =>
        entry.kind === "log" && Arr.some(entry.items, Schema.is(Intended)),
    )
    expect(Option.getOrUndefined(batchI)).toMatchObject(
      logBatch(
        "SnapshotTaken",
        "ReviewChecked",
        "HandoffApproved",
        "Intended",
        "ReviewScoped",
        "LauncherRecorded",
        "BriefRecorded",
        "SnapshotKept",
      ),
    )
    const sessionId = yield* sessionIdOf(harness)
    expect(yield* lastWhere(harness, Schema.is(SnapshotTaken))).toEqual(
      new SnapshotTaken({ sessionId, forOpId: first.opId, tree: reviewedTree }),
    )
    expect(yield* lastWhere(harness, Schema.is(ReviewChecked))).toEqual(
      new ReviewChecked({
        sessionId,
        reviewOpId: first.opId,
        reviewedTree,
        currentTree: reviewedTree,
      }),
    )
    expect(yield* lastWhere(harness, Schema.is(HandoffApproved))).toMatchObject(
      {
        fromOpId: first.opId,
        toRole: Roles.Reviewer,
        tree: reviewedTree,
      },
    )
    expect((yield* lastWhere(harness, Schema.is(Intended))).step).toEqual({
      role: Roles.Reviewer,
      round: 0,
    })
    const brief = yield* briefOf(harness, second.opId)
    expect(brief).toContain(
      "## Handoff from the previous step\n\nWrote the greeting.\n",
    )
    expect(brief).not.toContain("Two problems.")
    expect(brief).toContain(
      `R1: Finding F1 of review ${first.opId} is overruled: The period ` +
        `is optional. (the finding: ${summaryF1})`,
    )
    expect((yield* finished(harness)).how).toBe(CloseKinds.Finished)
  })

const reReviewAfterCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    const first = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
    const second = yield* reviewed(harness, codexReviewClean)
    expect(second.outcome).toEqual(new Success())
    expect(yield* lastWhere(harness, Schema.is(HandoffApproved))).toMatchObject(
      {
        fromOpId: first.opId,
        toRole: Roles.Reviewer,
      },
    )
    expect((yield* lastWhere(harness, Schema.is(Intended))).step).toEqual({
      role: Roles.Reviewer,
      round: 1,
    })
    const brief = yield* briefOf(harness, second.opId)
    expect(brief).toContain("## Handoff from the previous step\n\nNamed Ada.\n")
    expect(brief).not.toContain("Wrote the greeting.")
    expect(brief).not.toContain("Two problems.")
  })

const reReviewRefusedOnChangedTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* refusedFor(harness, attestedReview(harness), ["WrongState"])
    yield* overruled(harness, "F1", "The period is optional.")
    writeFileSync(
      `${harness.worktree.path}/greeting.txt`,
      "Changed after the review.\n",
    )
    yield* refusedFor(harness, attestedReview(harness), [
      "TreeChanged",
      "Drift",
    ])
    expect(harness.client.launches).toHaveLength(2)
  })

const supersessionShownInReReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
    yield* ruling(harness, "The period is required after all.", Option.some(1))
    yield* refusedFor(harness, overruled(harness, "F1", "Again."), [
      "FindingOverruledAlready",
    ])
    const second = yield* reviewed(harness, codexReviewClean)
    const brief = yield* briefOf(harness, second.opId)
    expect(brief).toContain(
      `R1 (superseded by R2): Finding F1 of review ${first.opId} is ` +
        `overruled: The period is optional. ` +
        `(the finding: ${summaryF1})\n\nR2 (supersedes R1): The period ` +
        `is required after all.\n\n`,
    )
  })

describe("review again after an overrule, through the Program", () => {
  it.effect(
    "runs on the reviewed tree with batch I [SnapshotTaken, " +
      "ReviewChecked, HandoffApproved, Intended] and the last edit's " +
      "handoff",
    () => withHarness({ repository: true }, reReviewRuns),
    repositoryHarnessMillis,
  )
  it.effect(
    "after a correction, keeps round 1 and takes the corrector's handoff",
    () => withHarness({ repository: true }, reReviewAfterCorrection),
    repositoryHarnessMillis,
  )
  it.effect(
    "is refused before an overrule, and with TreeChanged on a changed " +
      "tree after one",
    () => withHarness({ repository: true }, reReviewRefusedOnChangedTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows the superseded overrule ruling in the re-review's brief",
    () => withHarness({ repository: true }, supersessionShownInReReview),
    repositoryHarnessMillis,
  )
})
