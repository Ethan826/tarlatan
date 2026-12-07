// The gate through Program (client selection design, "Adversarial review";
// dogfood-23 owner rulings 2, 6 and 17). F1: Codex asks for changes, a
// correction, a passing Claude since-last departure, a logged `tl change`,
// then the flagless review (Codex, whole) runs on the current tree with no
// `ReviewChecked`, and once it passes the session closes; before the change
// the same review runs too. The gate stands though not last: Codex's
// findings all overruled, then a passing Claude re-review, and the session
// closes. After a passing gate review `review` is refused with
// `NoReviewOwed`; after one whose findings are all overruled it re-reviews
// as before, with `ReviewChecked`. The gate review's `HandoffApproved`
// approves the passing review and hands over the current tree, also when
// a re-review is allowed and a change was logged (correction 2, finding F5).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { ChangeRecorded } from "../../src/domain/change-events.ts"
import { HandoffApproved, SnapshotTaken } from "../../src/domain/events.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import {
  claudeReviewClean,
  claudeReviewFinding,
} from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { changed } from "./change-steps.ts"
import { attestedReview } from "./handoff-commands.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  corrected,
  finished,
  reviewed,
} from "./handoff-steps.ts"
import {
  claudeSinceLast,
  claudeWhole,
  lastBatchI,
  reviewedWith,
} from "./gate-steps.ts"
import { lastWhere, overruled } from "./rulings-fixtures.ts"
import { logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"

/** Batch I of a review after an edit or of the gate owed: no check. */
const reviewBatch = logBatch(
  "SnapshotTaken",
  "HandoffApproved",
  "Intended",
  "ReviewScoped",
  "LauncherRecorded",
  "BriefRecorded",
  "SnapshotKept",
)

/**
 * Codex asks, a correction, and a passing Claude since-last departure.
 * Returns that review's op id.
 */
const claudePassedAfterCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    const passed = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    expect(passed.outcome).toEqual(new Success())
    return passed.opId
  })

/** The tree handed to the last review that ran: its `HandoffApproved`'s. */
const lastHandedTree = (harness: Harness) =>
  Effect.map(lastWhere(harness, Schema.is(HandoffApproved)), (handed) => {
    expect(handed.toRole).toBe(Roles.Reviewer)
    return handed.tree
  })

/**
 * Edits greeting.txt and logs it with `tl change`; returns the new current
 * tree, checked to differ from `before`.
 */
const changedFrom = (harness: Harness, before: string) =>
  Effect.gen(function* () {
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "Hello, Ada!\n")
    yield* changed(harness)
    const change = yield* lastWhere(harness, Schema.is(ChangeRecorded))
    expect(change.to).not.toBe(before)
    return change.to
  })

/**
 * The gate review's batch I approves the passing review `passedOpId` and
 * hands over the current tree `currentTree`, which its snapshot took too
 * (correction 2, finding F5).
 */
const gateApproved = (
  harness: Harness,
  passedOpId: string,
  currentTree: string,
) =>
  Effect.gen(function* () {
    const approval = yield* lastWhere(harness, Schema.is(HandoffApproved))
    const taken = yield* lastWhere(harness, Schema.is(SnapshotTaken))
    expect({
      fromOpId: approval.fromOpId,
      toRole: approval.toRole,
      tree: approval.tree,
      taken: taken.tree,
    }).toEqual({
      fromOpId: passedOpId,
      toRole: Roles.Reviewer,
      tree: currentTree,
      taken: currentTree,
    })
  })

/**
 * The flagless gate review runs, with no `ReviewChecked`, approving the
 * passing review `passedOpId` on the current tree `currentTree`, then the
 * session closes.
 */
const gateRunsThenCloses = (
  harness: Harness,
  passedOpId: string,
  currentTree: string,
) =>
  Effect.gen(function* () {
    harness.trace.length = 0
    const gate = yield* reviewed(harness, codexReviewClean)
    expect(gate.outcome).toEqual(new Success())
    expect(lastBatchI(harness)).toMatchObject(reviewBatch)
    yield* gateApproved(harness, passedOpId, currentTree)
    expect((yield* finished(harness)).how).toBe(CloseKinds.Finished)
  })

const gateAfterChange = (harness: Harness) =>
  Effect.gen(function* () {
    const passed = yield* claudePassedAfterCorrection(harness)
    const current = yield* changedFrom(harness, yield* lastHandedTree(harness))
    yield* gateRunsThenCloses(harness, passed, current)
  })

const gateBeforeChange = (harness: Harness) =>
  Effect.gen(function* () {
    const passed = yield* claudePassedAfterCorrection(harness)
    const current = yield* lastHandedTree(harness)
    yield* gateRunsThenCloses(harness, passed, current)
  })

/**
 * The gate owed while `awaitsReReview` also holds: a Claude departure asks
 * for changes, its one finding is overruled, and a change is logged; the
 * flagless review takes the gate's current-tree rule, with no
 * `ReviewChecked`, and approves the Claude review on the changed tree.
 */
const gateOwedWithReReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const asked = yield* reviewedWith(harness, claudeWhole, claudeReviewFinding)
    expect(asked.outcome).toBeInstanceOf(ChangesRequested)
    const reviewedTree = yield* lastHandedTree(harness)
    yield* overruled(harness, "F1", "The name is optional.")
    const current = yield* changedFrom(harness, reviewedTree)
    yield* gateRunsThenCloses(harness, asked.opId, current)
  })

const gateStandsNotLast = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* overruled(harness, "F1", "The name is optional.")
    const again = yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    expect(again.outcome).toEqual(new Success())
    expect((yield* finished(harness)).how).toBe(CloseKinds.Finished)
  })

const noReviewOwed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* refusedFor(harness, attestedReview(harness), ["NoReviewOwed"])
  })

const reReviewAfterAllOverruled = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* overruled(harness, "F1", "The name is optional.")
    harness.trace.length = 0
    const again = yield* reviewed(harness, codexReviewClean)
    expect(again.outcome).toEqual(new Success())
    expect(lastBatchI(harness)).toMatchObject(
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
  })

describe("the gate through Program", () => {
  it.effect(
    "runs the gate review after a logged change, with no ReviewChecked, " +
      "and closes after it (F1)",
    () => withHarness({ repository: true }, gateAfterChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "runs the same gate review with no change logged",
    () => withHarness({ repository: true }, gateBeforeChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "runs the gate owed on the current tree when a re-review is also " +
      "allowed, approving the passing review",
    () => withHarness({ repository: true }, gateOwedWithReReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "closes when a gate stands though a Claude re-review came last",
    () => withHarness({ repository: true }, gateStandsNotLast),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses review with NoReviewOwed after a passing gate review",
    () => withHarness({ repository: true }, noReviewOwed),
    repositoryHarnessMillis,
  )
  it.effect(
    "re-reviews with ReviewChecked after every finding of the gate is " +
      "overruled",
    () => withHarness({ repository: true }, reReviewAfterAllOverruled),
    repositoryHarnessMillis,
  )
})
