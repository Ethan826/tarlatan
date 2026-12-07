// The correction brief after a back-up to the review (finding F3 of review
// mxdipt2p-ex8mkr; dogfood-25 owner rulings 5 and 7), through Program with
// real snapshots. A file added and logged with `tl change` after a review
// asking for changes, then a back-up to that review, leaves the reviewed
// tree, without the file. The correction then lists the change as history,
// says the tree does not hold it and keeps today's opening; it never tells
// the corrector to keep it. Without the back-up, the same change is held
// and kept. The re-review after the correction says of the change only what
// is known: after the back-up, that it is on no chain of logged changes to
// the tree under review or to the correction's start; without it, that the
// correction started from a tree that holds it (finding F1 of review
// mxdjoba3-z7tiuj).
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { Roles } from "../../src/domain/roles.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterFindings, corrected, reviewed } from "./handoff-steps.ts"
import { changed, changeNote } from "./change-steps.ts"
import {
  backedUpTo,
  briefOf,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** What the brief says of a change the corrected tree holds. */
const held = "This tree holds this change. Keep it."

/** What the brief says of a change the corrected tree does not hold. */
const notHeld =
  "This change is on no chain of logged changes from the reviewed tree\n" +
  "to this tree."

/** What a review brief says of a change neither of its trees holds (F1). */
const reviewNotHeld =
  "This change is on no chain of logged changes to this tree or to the\n" +
  "tree the agent's last step started from."

/** What a review brief says of a change the last step's start holds. */
const startHeld =
  "The tree the agent's last step started from holds this change; this\n" +
  "tree is on no chain of logged changes through it."

/**
 * The re-review after the correction, clean; returns its brief, whose
 * logged changes are those since the first review.
 */
const reReviewBrief = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewed(harness, codexReviewClean)
    return yield* briefOf(
      harness,
      yield* launchedAt(harness, Roles.Reviewer, 1),
    )
  })

/** The worktree path of the owner's added file. */
const addedPath = (harness: Harness) => `${harness.worktree.path}/added.txt`

/**
 * A review asking for changes, then the owner's new file `added.txt`
 * logged with `tl change`; returns the change and the review's `Intended`.
 */
const reviewedThenAdded = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    writeFileSync(addedPath(harness), "Added by the owner.\n")
    const logged = yield* changed(harness)
    return { review, logged }
  })

/** The brief of the first correction launched. */
const correctionBrief = (harness: Harness) =>
  Effect.flatMap(launchedAt(harness, Roles.Corrector, 0), (intent) =>
    briefOf(harness, intent),
  )

const afterBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    const { review, logged } = yield* reviewedThenAdded(harness)
    yield* backedUpTo(harness, toAttemptOf(review))
    expect(existsSync(addedPath(harness))).toBe(false)
    yield* corrected(harness)
    const brief = yield* correctionBrief(harness)
    expect(brief).toContain(
      `You correct tree ${logged.from}. The working directory holds that` +
        " tree, and\nthe owner's findings below were made against it.\n\n",
    )
    expect(brief).toContain(
      `Change ${logged.opId}, logged by owner: ` +
        `"${changeNote}"\n\n${notHeld}\n\n` +
        'Paths:\n- Added "added.txt"',
    )
    expect(brief).toContain(`Each says whether tree\n${logged.from} holds it:`)
    expect(brief).not.toContain(held)
    expect(brief).not.toContain("also holds")
    const reReview = yield* reReviewBrief(harness)
    expect(reReview).toContain(
      `Change ${logged.opId}, logged by owner: ` +
        `"${changeNote}"\n\n${reviewNotHeld}\n\n` +
        'Paths:\n- Added "added.txt"',
    )
    expect(reReview).not.toContain("This tree holds this change.")
    expect(reReview).not.toContain(startHeld)
    expect(reReview).not.toContain("the rest of the diff")
  })

const withoutBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    const { logged } = yield* reviewedThenAdded(harness)
    yield* corrected(harness)
    const brief = yield* correctionBrief(harness)
    expect(brief).toContain(
      `${logged.from}; tree ${logged.to} also holds the changes logged since` +
        " the\nreview",
    )
    expect(brief).toContain(
      `"${changeNote}"\n\n${held}\n\nPaths:\n- Added "added.txt"`,
    )
    expect(brief).not.toContain(notHeld)
    const review = yield* reReviewBrief(harness)
    expect(review).toContain(
      `"${changeNote}"\n\n${startHeld}\n\nPaths:\n- Added "added.txt"`,
    )
    expect(review).not.toContain(reviewNotHeld)
  })

describe("the correction brief and a back-up to the review (F3)", () => {
  it.effect(
    "after a back-up to the review lists the change as not held, not kept",
    () => withHarness({ repository: true }, afterBackUp),
    repositoryHarnessMillis,
  )
  it.effect(
    "without the back-up says the tree holds the change and keeps it",
    () => withHarness({ repository: true }, withoutBackUp),
    repositoryHarnessMillis,
  )
})
