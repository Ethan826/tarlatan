// The design's adversarial examples through Program with real snapshots
// (dogfood-25 owner rulings 1 to 3; design section 5, "Distinguishing
// examples"). After a review, a hand edit logged with `tl change` keeps the
// tree in the accepted set: `close --finished` closes, with a standing gate
// and again with `--without-gate`; the re-review after a partial overrule
// runs; `correct` runs, and each appends `ReviewChecked` naming the change.
// Today's equality refused each with `TreeChanged` (dogfood-22's
// drift-adversarial.test.ts). Guard: a back-up to a passing review, then
// `close --finished`, closes as before.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { ReviewChecked } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  corrected,
  eventsWhere,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { changed } from "./change-steps.ts"
import { claudeWhole, closedWithoutGate, reviewedWith } from "./gate-steps.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Writes the owner's hand edit to the tracked `greeting.txt`. */
const handEdit = (harness: Harness) => {
  writeFileSync(
    `${harness.worktree.path}/greeting.txt`,
    "Fixed by the owner.\n",
  )
}

/** The last `ReviewChecked` in the log; the test fails when there is none. */
const lastChecked = (harness: Harness) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(ReviewChecked)), (checked) =>
    Effect.fromOption(Arr.last(checked)),
  )

/**
 * After `setup` and a hand edit logged with `tl change`, `command` runs, and
 * its `ReviewChecked` names the change, the change's tree current, against
 * the tree the review was given.
 */
const runsAfterChange =
  (
    setup: (harness: Harness) => Effect.Effect<unknown, unknown>,
    command: (harness: Harness) => Effect.Effect<unknown, unknown>,
  ) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      const review = yield* launchedAt(harness, Roles.Reviewer, 0)
      handEdit(harness)
      const logged = yield* changed(harness)
      yield* command(harness)
      expect(yield* lastChecked(harness)).toEqual(
        new ReviewChecked({
          sessionId: yield* sessionIdOf(harness),
          reviewOpId: review.opId,
          reviewedTree: logged.from,
          currentTree: logged.to,
          changes: Option.some([logged.opId]),
        }),
      )
    })

/** A review asking for two changes, one of them overruled. */
const overruledReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
  })

/** A session whose last review is a passing Claude review: no gate. */
const claudePassed = (harness: Harness) =>
  Effect.andThen(
    afterImplement(harness),
    reviewedWith(harness, claudeWhole, claudeReviewClean),
  )

/** `close --finished`, its printed changes the one logged. */
const closesWithChange = (harness: Harness) =>
  Effect.gen(function* () {
    const closed = yield* finished(harness)
    expect(closed.postReviewChanges).toHaveLength(1)
  })

/** `close --finished --without-gate --note`. */
const closesWithoutGate = (harness: Harness) =>
  closedWithoutGate(harness, "Codex is out of quota until Monday")

/** A back-up to the passing review, then `close --finished`. */
const backUpToReviewThenClose = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* backedUpTo(harness, toAttemptOf(review))
    const closed = yield* finished(harness)
    expect(closed.postReviewChanges).toEqual([])
    const checked = yield* lastChecked(harness)
    expect(checked.currentTree).toBe(checked.reviewedTree)
    expect(checked.changes).toEqual(Option.none())
  })

describe("the accepted set through Program (dogfood-25)", () => {
  it.effect(
    "review_pass, hand_edit, change, close --finished closes with the " +
      "gate standing",
    () =>
      withHarness(
        { repository: true },
        runsAfterChange(afterClean, closesWithChange),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "review_pass, hand_edit, change, close --finished --without-gate closes",
    () =>
      withHarness(
        { repository: true },
        runsAfterChange(claudePassed, closesWithoutGate),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "review_changes, overrule (partial), hand_edit, change, re-review runs",
    () =>
      withHarness(
        { repository: true },
        runsAfterChange(overruledReview, (harness) =>
          reviewed(harness, codexReviewClean),
        ),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "review_changes, hand_edit, change, correct runs",
    () =>
      withHarness(
        { repository: true },
        runsAfterChange(afterFindings, (harness) => corrected(harness)),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "guard: review_pass, back-up to the review, close --finished closes",
    () => withHarness({ repository: true }, backUpToReviewThenClose),
    repositoryHarnessMillis,
  )
})
