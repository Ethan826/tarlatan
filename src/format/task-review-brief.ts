// The brief of a task review (dogfood-17 owner ruling 4; design "The
// task-review brief"): its own lead sentence, where the reviewer may read
// (only the working directory, the live supervisor worktree, and the
// include copies) and what tarlatan observed of that worktree when the
// review began, its HEAD and whether it was clean, named as an
// observation the worktree may no longer match (the owner's ruling R6 on
// review mx8eleha-9lq3ss, F2), the task's text from the copy tarlatan
// published, exactly as decoded (dogfood-18a ruling 4), the include copies'
// paths, labeled as the drafter's material, the task path's rulings in
// force (dogfood-18 owner ruling 3), the reviewer's denial rule (a denied
// read is routing, a denied effect a stop, and a stopped review writes the
// `Review incomplete:` marker; dogfood-26 ruling 11), the design's five
// questions, and the findings block format the review brief ends with. The
// denial rule is the Codex review brief's, `codexReviewerDenialRule` from
// denials.ts: temporary files and caches go under `$TMPDIR`, the one path
// the reviewer may write, and a write refused anywhere is a denial
// (dogfood-33 ruling 5).
// It does no I/O and writes nothing that was not passed in, apart from its
// own fixed wording.
import { Array, Formatter, Match, String } from "effect"
import type { Revision } from "../domain/ids.ts"
import type { ReviewedWorktree } from "../domain/task-review-events.ts"
import type { TaskRulingAdded } from "../domain/task-ruling-events.ts"
import { findingsBlockFormat } from "./brief-instructions.ts"
import { freshSession } from "./brief.ts"
import { codexReviewerDenialRule } from "./denials.ts"

/** What a task review's brief is built from; see {@link taskReviewBrief}. */
export interface TaskReviewBriefInput {
  /** The task's text, decoded from the published copy's bytes. */
  readonly task: string
  /** The include copies' paths, in the owner's order. */
  readonly includeCopies: ReadonlyArray<string>
  /**
   * The supervisor worktree's HEAD as the task review's observation
   * checked it; Codex reads the live worktree afterwards (dogfood-18a, the
   * owner's ruling R4, F3).
   */
  readonly headRevision: Revision
  /**
   * Whether the worktree held changes beyond HEAD when the review's observation
   * ran (owner ruling R4, F3).
   */
  readonly worktree: ReviewedWorktree
  /**
   * The task path's rulings in force, in task-ruling order (dogfood-18 owner
   * ruling 3).
   */
  readonly rulings: ReadonlyArray<TaskRulingAdded>
}

/** What separates the lines of a paragraph. */
const lineBreak = "\n"

/** What separates a brief's paragraphs: one blank line. */
const paragraphBreak = "\n\n"

/** What the brief says in place of a task that is empty. */
const emptyText = "(empty)"

/**
 * The brief's lead sentence (owner ruling 4): who the reviewer is and what it
 * reviews.
 */
const lead =
  "You are the task reviewer: you review one task file before an " +
  "implementer is given it."

/** The design's five questions (design "The task-review brief"). */
const questions = Array.join(
  [
    "1. Can the implementer carry the task out inside its sandbox, with every",
    "   input inside the worktree? What can only the coordinator or the",
    "   owner provide?",
    "2. Is the task faithful to the documents it cites? Name contradictions",
    "   and gaps.",
    "3. For each fact in its tests table: does the counterexample separate",
    "   the fact from its nearest weaker variant? Which facts are missing?",
    "4. Which existing tests and gates will the change break that the task",
    "   does not list?",
    "5. What needs the owner's decision rather than a change to the text?",
  ],
  lineBreak,
)

/**
 * The lead of "Your reply", before the findings block format on the same line.
 */
const replyLead =
  "Answer the five questions, each finding citing the file and line " +
  "it rests on."

/**
 * The line before the include copies' paths: they are the drafter's
 * material, to check rather than to trust (dogfood-18 owner ruling 3;
 * Pinnule item 20).
 */
const includesIntroduction =
  "These files are the drafter's material: check what they say rather than\n" +
  "trust it. Each include file, by the path of its copy, as a JSON string:"

/**
 * What the brief says when the task review has no include, or the task no
 * ruling in force.
 */
const noneText = "None."

/**
 * The heading of the task rulings in force: it says they are the owner's
 * and not to be reopened, so it says so even over `None.` (dogfood-18
 * owner ruling 3; finding F1 of review mx90rkny-dpies1).
 */
const rulingsHeading = "Owner's task rulings (not to be reopened)"

/**
 * The line before the task rulings in force: they are the owner's and
 * are not to be reopened (dogfood-18 owner ruling 3; design ruling 3).
 */
const rulingsIntroduction =
  "These rulings are the owner's, made on this task file. Each settles its\n" +
  "point: do not reopen it, and do not report again a finding it settles."

/**
 * The task-review brief (dogfood-17 owner ruling 4): the lead sentence and
 * the fresh-session statement; where the reviewer may read, which is the
 * working directory, the live supervisor worktree, and the include
 * copies, and nothing else, with `$TMPDIR` the one exception, where it
 * may create, write and read temporary files, writing nowhere else
 * (dogfood-33 ruling 5; review F6), followed by what tarlatan observed
 * when the review began: `headRevision`, clean or HEAD plus uncommitted
 * changes as `worktree` says, which the worktree may no longer match; the
 * task's text exactly as decoded, trailing whitespace included, or
 * `(empty)` for a task of zero bytes (dogfood-18a ruling 4); each include
 * copy's path as a JSON string, so a newline cannot pass for another
 * entry, after the label that they are the drafter's material, to check
 * rather than trust, or `None.`; the task path's rulings in force, each
 * with its id, digest, settled ids and text, under a heading saying they
 * are the owner's and not to be reopened, or `None.` (dogfood-18 owner
 * ruling 3); the stop rule; the five questions; and the reply, which ends
 * with the {@link findingsBlockFormat}. Paragraphs are joined by blank
 * lines and the brief ends in one newline.
 */
export const taskReviewBrief = (input: TaskReviewBriefInput): string =>
  `${Array.join(
    [
      `${lead}\n${freshSession}`,
      section("Where you read", readScope(input.headRevision, input.worktree)),
      section("Task", taskText(input.task)),
      section("Include files", includesText(input.includeCopies)),
      section(rulingsHeading, rulingsText(input.rulings)),
      section("If something is denied", codexReviewerDenialRule),
      section("Questions", questions),
      section("Your reply", `${replyLead} ${findingsBlockFormat}`),
    ],
    paragraphBreak,
  )}${lineBreak}`

/** A second-level heading and its body. */
const section = (heading: string, body: string) =>
  `## ${heading}${paragraphBreak}${body}`

/**
 * Where the reviewer reads: the live worktree, as it is when read, and the
 * include copies, read-only; then what tarlatan observed when the review
 * began, `head` clean or `head` plus uncommitted changes (owner ruling R4,
 * F3), which the worktree may no longer match (the owner's ruling R6 on
 * review mx8eleha-9lq3ss, F2).
 */
const readScope = (head: Revision, worktree: ReviewedWorktree) =>
  "The working directory is the repository's supervisor worktree, which you\n" +
  "read live, as it is now. Read only inside it and the include files " +
  "listed\n" +
  "below, and nothing else. The one exception is `$TMPDIR`: you may\n" +
  "create, write and read temporary files there, and write nowhere else.\n" +
  "Change nothing else.\n" +
  "When this review began, tarlatan observed the worktree at\n" +
  `${observedText(head, worktree)}. It may have changed since.`

/**
 * The observed revision, with the worktree's state then: clean, or HEAD plus
 * uncommitted changes.
 */
const observedText = (head: Revision, worktree: ReviewedWorktree) =>
  Match.valueTags(worktree, {
    WorktreeClean: () => `revision ${head}, clean`,
    WorktreeUncommitted: () =>
      `revision ${head}, HEAD plus uncommitted changes`,
  })

/**
 * The task's text exactly as decoded, trailing whitespace, final newlines
 * and a byte order mark kept, so the reviewer reads the bytes the copy
 * holds (dogfood-18a ruling 4); only a task of zero bytes is `(empty)`.
 */
const taskText = (task: string) => (String.isEmpty(task) ? emptyText : task)

/**
 * The include copies' paths, one per line, or the statement that there are
 * none.
 */
const includesText = (copies: ReadonlyArray<string>) =>
  Array.isReadonlyArrayNonEmpty(copies)
    ? includesIntroduction +
      paragraphBreak +
      Array.join(Array.map(copies, includeLine), lineBreak)
    : noneText

/** One include copy's line: its path as a JSON string. */
const includeLine = (copy: string) => `- ${Formatter.formatJson(copy)}`

/**
 * The task rulings in force (dogfood-18 owner ruling 3): the line saying
 * they are the owner's and not to be reopened, then each ruling, entries
 * separated by a blank line; `None.` when there is none.
 */
const rulingsText = (rulings: ReadonlyArray<TaskRulingAdded>) =>
  Array.isReadonlyArrayNonEmpty(rulings)
    ? rulingsIntroduction +
      paragraphBreak +
      Array.join(Array.map(rulings, rulingEntry), paragraphBreak)
    : noneText

/**
 * One task ruling: its id, the digest of the task file it was made at,
 * the qualified ids it settles, each as a JSON string, or `none`, then its
 * text exactly as recorded on the lines after.
 */
const rulingEntry = (ruling: TaskRulingAdded) =>
  `${ruling.rulingId}, made at digest ${ruling.taskSha256}, ` +
  `settles ${settlesText(ruling.settles)}:` +
  `${lineBreak}${ruling.text}`

/** The settled ids as JSON strings joined by `, `, or `none`. */
const settlesText = (settles: ReadonlyArray<string>) =>
  Array.isReadonlyArrayNonEmpty(settles)
    ? Array.join(
        Array.map(settles, (id) => Formatter.formatJson(id)),
        ", ",
      )
    : "none"
