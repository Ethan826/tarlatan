// `task status`'s text and JSON (dogfood-17 owner ruling 5), as `next`
// renders its report: one item per line in stable wording, every line made
// reversibly printable, so a path or a reason can neither add a line nor
// reach the terminal as an escape sequence. `--json` is the report encoded
// through `TaskStatusJson`, so a script decodes it with the same schema.
import { Array as Arr, Match, Option, Schema, String as Str } from "effect"
import { memberName } from "../domain/member-name.ts"
import { StepOutcome } from "../domain/outcomes.ts"
import {
  printableJsonString,
  reversiblyPrintable,
} from "../domain/printable.ts"
import type { Revision } from "../domain/ids.ts"
import type {
  ReviewedWorktree,
  TaskReviewRollout,
} from "../domain/task-review-events.ts"
import {
  type FileIntegrity,
  type TaskDigestReviews,
  type TaskFileNow,
  type TaskReviewDone,
  type TaskReviewGroup,
  type TaskReviewIncomplete,
  type TaskReviewShown,
  TaskStatusOutcome,
  type TaskStatusReport,
  type TaskStatusStateMissing,
} from "../domain/task-status.ts"
import type { TaskRulingShown } from "../domain/task-rulings.ts"
import type { ShownCost } from "../domain/step-cost-totals.ts"
import { costText } from "./cost-text.ts"

/**
 * `task status`'s report as JSON: {@link TaskStatusOutcome} through its JSON
 * codec, which decodes what it encodes.
 */
export const TaskStatusJson = Schema.toCodecJson(TaskStatusOutcome)

/**
 * The indent of a review's lines under its digest, and of a file's under its
 * review.
 */
const indent = "  "

/**
 * `outcome` as the owner reads it: one item per line, joined by newlines
 * with none after the last, each line `reversiblyPrintable` except a
 * ruling's settles line, whose ids are printable JSON strings. The path and
 * what is there now; then each digest, the current one first, with the
 * other paths of the same bytes, and each review with its outcome, whether
 * it is usable, its findings count, its rollout, its cost (dogfood-20 owner
 * ruling 7) and each file with `intact` or `changed or missing`; an
 * incomplete review with its process group and start time, or that no launch
 * was recorded, and its cost, `unrecorded`; then the path's
 * task rulings in id order, or `rulings: none` (dogfood-18 owner ruling 11).
 */
export const renderTaskStatus = (outcome: TaskStatusOutcome): string =>
  Arr.join(
    Match.valueTags(outcome, {
      TaskStatusReport: reportLines,
      TaskStatusStateMissing: missingLines,
    }),
    "\n",
  )

/** Lines made reversibly printable, each one whole. */
const printedLines = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  Arr.map(lines, reversiblyPrintable)

/**
 * The lines for a state directory with no log: the state, then the
 * report on an empty history, so the path and what is there now are
 * still shown (correction 2, finding F4).
 */
const missingLines = (
  missing: TaskStatusStateMissing,
): ReadonlyArray<string> => [
  ...printedLines([
    `state: missing; no project log at ${missing.logPath}`,
    `state directory: ${missing.stateDir}`,
    "reviews: none recorded without a project log",
  ]),
  ...reportLines(missing.report),
]

/** The report's lines, each printable. */
const reportLines = (report: TaskStatusReport): ReadonlyArray<string> => [
  ...printedLines([
    `task: ${report.taskPath}`,
    `now: ${nowText(report.now)}`,
    ...Arr.match(report.digests, {
      onEmpty: () => ["reviews: none"],
      onNonEmpty: (digests) => Arr.flatMap(digests, digestLines),
    }),
  ]),
  ...Arr.match(report.rulings, {
    onEmpty: () => ["rulings: none"],
    onNonEmpty: (rulings) => Arr.flatMap(rulings, rulingLines),
  }),
]

/**
 * One task ruling's lines (dogfood-18 owner ruling 11): its id, the digest
 * it was made at, `in force` or `superseded by T<n>`, then what it settles
 * and its text, each on its own indented line. The first and last lines
 * are made reversibly printable whole; the settles line is printable as
 * built, so its JSON escapes are kept as they are (finding F1 of review
 * mx91kr17-de631f).
 */
const rulingLines = (ruling: TaskRulingShown): ReadonlyArray<string> => [
  reversiblyPrintable(
    `ruling ${ruling.rulingId} digest ${ruling.taskSha256} ${Option.match(
      ruling.supersededBy,
      {
        onNone: () => "in force",
        onSome: (later) => `superseded by ${later}`,
      },
    )}`,
  ),
  `${indent}settles: ${settlesText(ruling.settles)}`,
  reversiblyPrintable(`${indent}text: ${ruling.text}`),
]

/**
 * The qualified ids a ruling settles, each as a printable JSON string,
 * joined by `, `, or `none`: a finding id may hold a space, a comma or a
 * quote, so only a quoted id has a boundary no id can forge (finding F2 of
 * review mx90rkny-dpies1), and each reads back with `JSON.parse` to the id
 * (finding F1 of review mx91kr17-de631f).
 */
const settlesText = (settles: ReadonlyArray<string>): string =>
  Arr.match(settles, {
    onEmpty: () => "none",
    onNonEmpty: (ids) => Arr.join(Arr.map(ids, printableJsonString), ", "),
  })

/**
 * One digest's lines: the digest, the same-bytes paths, then each review or the
 * line saying there is none.
 */
const digestLines = (digest: TaskDigestReviews): ReadonlyArray<string> => [
  `digest ${digest.sha256} ${digest.current ? "current" : "earlier"}`,
  ...Arr.map(digest.samePaths, (path) => `${indent}same bytes: ${path}`),
  ...Arr.match(digest.reviews, {
    onEmpty: () => [`${indent}review: none`],
    onNonEmpty: (reviews) => Arr.flatMap(reviews, reviewLines),
  }),
]

/** One review's lines. */
const reviewLines = (review: TaskReviewShown): ReadonlyArray<string> =>
  Match.valueTags(review, {
    TaskReviewDone: doneLines,
    TaskReviewIncomplete: incompleteLines,
  })

/** A recorded review: its outcome line, its rollout, its cost and files. */
const doneLines = (done: TaskReviewDone): ReadonlyArray<string> => [
  doneLine(done),
  `${indent}${indent}rollout: ${rolloutText(done.rollout)}`,
  costLine(done.cost),
  ...Arr.map(done.files, fileLine),
]

/** A review's cost line (dogfood-20 owner ruling 7). */
const costLine = (cost: ShownCost): string =>
  `${indent}${indent}cost: ${costText(cost)}`

/**
 * An incomplete review: its group and start time, or that no launch was
 * recorded, its cost, which is `unrecorded`, and its files.
 */
const incompleteLines = (
  incomplete: TaskReviewIncomplete,
): ReadonlyArray<string> => [
  Str.ReducerConcat.combineAll([
    `${indent}review ${incomplete.opId} ${incomplete.client} incomplete `,
    `${Option.getOrElse(
      Option.map(
        incomplete.group,
        (group) => `group ${String(group.pgid)} started ${startedText(group)}`,
      ),
      () => "launch not recorded",
    )} ${reviewedText(incomplete.headRevision, incomplete.worktree)}`,
  ]),
  costLine(incomplete.cost),
  ...Arr.map(incomplete.files, fileLine),
]

/**
 * What the reviewer was given to read (owner ruling R4, F3): `head <rev>`
 * for a clean worktree, and `head <rev> plus uncommitted changes <digest>`
 * when the worktree held changes beyond HEAD.
 */
const reviewedText = (head: Revision, worktree: ReviewedWorktree): string =>
  Match.valueTags(worktree, {
    WorktreeClean: () => `head ${head}`,
    WorktreeUncommitted: (uncommitted) =>
      `head ${head} plus uncommitted changes ${uncommitted.changesSha256}`,
  })

/** A recorded review's outcome line: outcome, usability, findings, scope. */
const doneLine = (done: TaskReviewDone): string =>
  Str.ReducerConcat.combineAll([
    `${indent}review ${done.opId} ${done.client} ${outcomeName(done)} `,
    `${done.usable ? "usable" : "not usable"} findings ${findingsText(done)} `,
    reviewedText(done.headRevision, done.worktree),
  ])

/** The name of a recorded review's outcome. */
const outcomeName = (done: TaskReviewDone): string =>
  memberName(StepOutcome.members, done.outcome)

/** The number of findings a review recorded, or `none`. */
const findingsText = (done: TaskReviewDone): string =>
  Option.getOrElse(Option.map(done.findings, String), () => "none")

/** When a review's process group started, or `unknown`. */
const startedText = (group: TaskReviewGroup): string =>
  Option.getOrElse(group.leaderStartedAt, () => "unknown")

/** The task file's state now: its digest, or `absent`. */
const nowText = (now: TaskFileNow): string =>
  Match.valueTags(now, {
    TaskFilePresent: (present) => present.sha256,
    TaskFileAbsent: () => "absent",
  })

/** A rollout record in words. */
const rolloutText = (rollout: TaskReviewRollout): string =>
  Match.valueTags(rollout, {
    RolloutRecorded: (recorded) => `recorded ${recorded.rolloutPath}`,
    RolloutMissing: (missing) => `missing: ${missing.reason}`,
  })

/** One file and its integrity. */
const fileLine = (file: FileIntegrity) =>
  `${indent}${indent}file ${file.path} ${integrityText(file)}`

/** Whether a file is as recorded, in words. */
const integrityText = (file: FileIntegrity) =>
  file.intact ? "intact" : "changed or missing"
