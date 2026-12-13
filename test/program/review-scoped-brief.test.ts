// The scoped brief through Program (dogfood-23 owner rulings 11 and 18): a
// since-last review after a correction briefs the findings file that
// correction received, read from its published copy (a finding the owner
// deleted is absent), and after a withdrawn correction with other findings
// the accepted one's; with no correction in between, the last review's
// recorded findings, its rulings and the empty diff's sentence; a copy
// replaced at its hash-named path stops the review with
// `RecordedFileChanged` before the snapshot: no snapshot staging step run,
// nothing appended, no grant, no launch (correction finding F4).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  BriefRecorded,
  Finished,
  HandoffApproved,
  Intended,
  ReviewScoped,
} from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { findingsCopyPath } from "../../src/program/findings-file.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { RecordedFileChanged } from "../../src/program/session-errors.ts"
import { stepEnded } from "../../src/program/session.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterImplement,
  commandOfCall,
  correctedFrom,
  eventsWhere,
  findingsFileOf,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { onlyF1Of, onlyF2Of, recordedDraft } from "./findings-draft-fixture.ts"
import { claudeSinceLast, reviewCommand, reviewedWith } from "./gate-steps.ts"
import { failAppendOf, retried } from "./retry-fixtures.ts"
import { lastWhere, overruled } from "./rulings-fixtures.ts"
import { eventsOf, rowsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith } from "./session-steps.ts"

/**
 * Another findings file, for a correction that is withdrawn: F2's section
 * alone, with a line added (dogfood-40a ruling 5; it held
 * `- F2: A withdrawn correction's finding.` before).
 */
const otherFindingsOf = (draft: string) =>
  `${onlyF2Of(draft)}A withdrawn correction's finding.\n`

/** The `BriefRecorded` of attempt `opId`. */
const briefRecordOf = (harness: Harness, opId: string) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
    Effect.fromOption(Arr.findFirst(briefs, (brief) => brief.opId === opId)),
  )

/** The text of the brief recorded for attempt `opId`. */
const briefOf = (harness: Harness, opId: string) =>
  Effect.map(briefRecordOf(harness, opId), (brief) =>
    readFileSync(brief.briefPath, "utf8"),
  )

/**
 * The section's lines from the trees to the findings' heading, for a review
 * of `tree` since `sinceTree` with greeting.txt the one path changed: the
 * exact text Program must pass the diff of those two trees into.
 */
const sincePathsText = (sinceTree: string, tree: string) =>
  `The last review was given tree ${sinceTree}. You review tree\n${tree}.` +
  "\n\nFrom `git diff-tree -r --name-status` between the two trees, each\n" +
  'path as a JSON string:\n\n- M "greeting.txt"\n\n' +
  "The findings the last correction was given:"

/**
 * The scoped review `opId`'s brief names the last reviewed tree, the tree
 * it reviews and the one path the correction changed between them, and the
 * hash its `BriefRecorded` holds is that of the published brief with the
 * section in it (correction finding F9).
 */
const pathsAndHashChecked = (harness: Harness, opId: string) =>
  Effect.gen(function* () {
    const record = yield* briefRecordOf(harness, opId)
    const bytes = readFileSync(record.briefPath)
    expect(sha256Of(bytes)).toBe(record.briefSha256)
    const scope = yield* lastWhere(harness, Schema.is(ReviewScoped))
    expect(scope.opId).toBe(opId)
    const sinceTree = yield* Effect.fromOption(scope.sinceTree)
    const handed = yield* lastWhere(harness, Schema.is(HandoffApproved))
    expect(handed.toRole).toBe(Roles.Reviewer)
    expect(handed.tree).not.toBe(sinceTree)
    expect(readFileSync(record.briefPath, "utf8")).toContain(
      sincePathsText(sinceTree, handed.tree),
    )
  })

/**
 * Writes the findings file `of` makes of the recorded draft as the owner's,
 * corrects from it, and gives its text.
 */
const correctedWith = (harness: Harness, of: (draft: string) => string) =>
  Effect.gen(function* () {
    const text = of(yield* recordedDraft(harness))
    writeFileSync(findingsFileOf(harness), text)
    yield* correctedFrom(harness, findingsFileOf(harness))
    return text
  })

/**
 * A Codex review with two findings, then a correction given only F1; gives
 * the findings file's text.
 */
const correctedOnF1 = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    return yield* correctedWith(harness, onlyF1Of)
  })

const correctionsFile = (harness: Harness) =>
  Effect.gen(function* () {
    const onlyF1 = yield* correctedOnF1(harness)
    const scoped = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    const brief = yield* briefOf(harness, scoped.opId)
    expect(brief).toContain("## Since the last review")
    expect(brief).toContain(
      "The findings the last correction was given:\n\n" + onlyF1,
    )
    expect(brief).not.toContain("Two problems.")
    yield* pathsAndHashChecked(harness, scoped.opId)
  })

const withdrawnCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    failAppendOf(harness, Schema.is(Finished))
    const ended = yield* Effect.exit(correctedWith(harness, otherFindingsOf))
    expect(Exit.isFailure(ended)).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* lastWhere(harness, Schema.is(Intended))
    yield* stepEnded(harness.context, intent)
    yield* retried(harness)
    const onlyF1 = yield* correctedWith(harness, onlyF1Of)
    const scoped = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    const brief = yield* briefOf(harness, scoped.opId)
    expect(brief).toContain(onlyF1)
    expect(brief).not.toContain("A withdrawn correction's finding.")
  })

const recordedFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
    const scoped = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    const brief = yield* briefOf(harness, scoped.opId)
    expect(brief).toContain("The findings the last review recorded:")
    expect(brief).toContain(`${first.opId}:F1`)
    expect(brief).toContain(`${first.opId}:F2`)
    expect(brief).toContain("No path changed since the last review.")
    expect(brief).toContain(
      `The owner's rulings on them:\n\nR1: Finding F1 of review ${first.opId}`,
    )
  })

const replacedCopyStops = (harness: Harness) =>
  Effect.gen(function* () {
    yield* correctedOnF1(harness)
    const approval = yield* lastWhere(harness, Schema.is(HandoffApproved))
    expect(approval.toRole).toBe(Roles.Corrector)
    const sha256 = yield* Effect.fromOption(approval.findingsSha256)
    const copy = findingsCopyPath(
      harness.dir,
      yield* sessionIdOf(harness),
      approval.fromOpId,
      sha256,
    )
    writeFileSync(copy, "- F9: A finding the owner never gave.\n")
    const launches = harness.client.launches.length
    const events = yield* eventsOf(harness)
    const rows = yield* rowsOf(harness)
    const gitBefore = Arr.length(harness.gitCalls)
    const exit = yield* Effect.exit(reviewCommand(harness, claudeSinceLast))
    failsWith(exit, Schema.is(RecordedFileChanged))
    expect(yield* eventsOf(harness)).toEqual(events)
    expect(yield* rowsOf(harness)).toEqual(rows)
    expect(harness.client.launches).toHaveLength(launches)
    expect(
      Arr.filter(Arr.drop(harness.gitCalls, gitBefore), stagesSnapshot),
    ).toEqual([])
  })

/**
 * Whether a git call is one of the snapshot's staging steps (read-tree,
 * add or write-tree into its temporary index; src/runtime/snapshot.ts).
 */
const stagesSnapshot = (call: Harness["gitCalls"][number]) =>
  Arr.some(
    ["read-tree", "add", "write-tree"],
    (step) => commandOfCall(call)[0] === step,
  )

describe("the scoped brief through Program", () => {
  it.effect(
    "briefs the findings file the correction received, from its copy",
    () => withHarness({ repository: true }, correctionsFile),
    repositoryHarnessMillis,
  )
  it.effect(
    "briefs the accepted correction's findings, not a withdrawn one's",
    () => withHarness({ repository: true }, withdrawnCorrection),
    repositoryHarnessMillis,
  )
  it.effect(
    "briefs the recorded findings, their rulings and an empty diff with no " +
      "correction between",
    () => withHarness({ repository: true }, recordedFindings),
    repositoryHarnessMillis,
  )
  it.effect(
    "stops before staging when the copy at its hash-named path changed",
    () => withHarness({ repository: true }, replacedCopyStops),
    repositoryHarnessMillis,
  )
})
