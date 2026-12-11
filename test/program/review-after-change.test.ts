// Carried F1 of dogfood-24 (dogfood-25 owner rulings 3 and 8): under the
// default policy, whose reviews between run `since-last`, after a review
// asking for two changes, an overrule of one and a change logged with `tl
// change`, `next`'s review line is allowed and the flagless re-review runs,
// Claude on the changes since the last review, its recorded base the last
// review's tree and its diff the change alone; the command and `next` agree.
// Guard: with a gate review owed and a change logged, the flagless review is
// the gate review, Codex on the whole tree, as before.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, NextAllowed } from "../../src/domain/next.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  reviewed,
} from "./handoff-steps.ts"
import { changed, changeNote } from "./change-steps.ts"
import { briefOf, keptOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { isReviewLine } from "./recorded-policy-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { launchedAs, nextOf } from "./schedule-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/**
 * Writes `text` to the new file `name` in the worktree and logs it: a path
 * the implementation never touched, so a scoped diff that is the change
 * alone names it alone (finding F7 of review mxdgizrc-u04zr5).
 */
const logFile = (harness: Harness, name: string, text: string) =>
  Effect.suspend(() => {
    writeFileSync(`${harness.worktree.path}/${name}`, text)
    return changed(harness)
  })

/** The owner's edit after the review: the new file `owner-note.txt`. */
const logEdit = (harness: Harness) =>
  logFile(harness, "owner-note.txt", "Fixed by the owner.\n")

/** Whether `next`'s review line is judged allowed. */
const reviewAllowed = (harness: Harness) =>
  Effect.map(nextOf(harness), (report) =>
    Arr.some(
      report.lines,
      (line) =>
        isReviewLine(line) &&
        Schema.is(JudgedCommand)(line) &&
        Schema.is(NextAllowed)(line.verdict),
    ),
  )

const reReviewAfterChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
    const first = yield* launchedAt(harness, Roles.Reviewer, 0)
    const base = yield* keptOf(harness, "start", Option.some(first.opId))
    const logged = yield* logEdit(harness)
    expect(yield* reviewAllowed(harness)).toBe(true)
    const again = yield* reviewed(harness, claudeReviewClean)
    expect(yield* launchedAs(harness, again.opId)).toEqual({
      client: Option.some(Clients.Claude),
      scope: Option.some(ReviewScopes.SinceLast),
      sinceTree: Option.some(base.tree),
    })
    const intent = yield* launchedAt(harness, Roles.Reviewer, 1)
    const brief = yield* briefOf(harness, intent)
    expect(brief).toContain(
      `The last review was given tree ${base.tree}. You review tree\n` +
        `${logged.to}.\n\n`,
    )
    expect(brief).toContain(
      'path as a JSON string:\n\n- A "owner-note.txt"\n\nThe findings',
    )
    expect(brief).toContain("## Logged changes since the last review")
    expect(brief).toContain(`Change ${logged.opId}, logged by owner`)
    expect(brief).toContain(
      `"${changeNote}"\n\nThis tree holds this change.\n\nPaths:`,
    )
  })

/**
 * Through Program: a change logged before the first review is in that
 * review's brief, which shows the changes since the open, and left out of
 * the correction's "Changes logged since the review", which shows only the
 * change logged after the review (dogfood-25 owner ruling 5; finding F7 of
 * review mxdgizrc-u04zr5); the correction lists it once, in "Changes
 * logged earlier in this session" (dogfood-37 ruling 10).
 */
const preReviewChangeShownOnce = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const before = yield* logFile(harness, "before.txt", "Before.\n")
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    const after = yield* logFile(harness, "after.txt", "After.\n")
    yield* corrected(harness)
    const review = yield* briefOf(
      harness,
      yield* launchedAt(harness, Roles.Reviewer, 0),
    )
    expect(review).toContain("## Logged changes since the last review")
    expect(review).toContain(`Change ${before.opId}, logged by owner`)
    expect(review).not.toContain(`Change ${after.opId}`)
    const correction = yield* briefOf(
      harness,
      yield* launchedAt(harness, Roles.Corrector, 0),
    )
    expect(correction).toContain("## Changes logged since the review")
    expect(correction).toContain(`Change ${after.opId}, logged by owner`)
    expect(correction).toContain('- Added "after.txt"')
    const [, sinceReview = ""] = correction.split(sinceHeading)
    const [windowSection = "", earlierRest = ""] =
      sinceReview.split(earlierHeading)
    expect(earlierRest).toContain(nextHeading)
    const [earlierSection = ""] = earlierRest.split(nextHeading)
    expect(windowSection).not.toContain(`Change ${before.opId}`)
    expect(windowSection).not.toContain('"before.txt"')
    expect(occurrences(earlierSection, `Change ${before.opId}`)).toBe(1)
    expect(occurrences(earlierSection, '"before.txt"')).toBe(1)
    expect(occurrences(correction, `Change ${before.opId}`)).toBe(1)
    expect(occurrences(correction, '"before.txt"')).toBe(1)
  })

/** The correction brief's heading of the changes since the review. */
const sinceHeading = "## Changes logged since the review"

/** The heading of the changes logged before the window (dogfood-37). */
const earlierHeading = "## Changes logged earlier in this session"

/** Where the section after the earlier changes' section begins. */
const nextHeading = "\n## "

/** How many times `part` occurs in `text`. */
const occurrences = (text: string, part: string) => text.split(part).length - 1

const gateAfterChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness, claudeReviewClean)
    yield* logEdit(harness)
    const gate = yield* reviewed(harness, codexReviewClean)
    expect(yield* launchedAs(harness, gate.opId)).toMatchObject({
      client: Option.some(Clients.Codex),
      scope: Option.some(ReviewScopes.Whole),
    })
  })

/** The default configuration's clients. */
const clients = defaultSourcedPolicy

describe("a review after a logged change (dogfood-25)", () => {
  it.effect(
    "the re-review after a partial overrule runs since-last, as next says",
    () => withHarness({ repository: true, clients }, reReviewAfterChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "a change before the first review: in its brief, earlier in the correction",
    () => withHarness({ repository: true, clients }, preReviewChangeShownOnce),
    repositoryHarnessMillis,
  )
  it.effect(
    "guard: an owed gate review still runs after a logged change",
    () => withHarness({ repository: true, clients }, gateAfterChange),
    repositoryHarnessMillis,
  )
})
