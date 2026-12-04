// What a task review decides (dogfood-17 owner rulings 2, 3 and 5): which
// findings its record carries, whether its brief fits one argument, which
// task reviews the log holds and which files each published, and what
// `task status` reports for a task path. Pure; Program reads the log and
// the files and passes in what it found.
import { Array as Arr, Option, Result, Schema, String, Struct } from "effect"
import type { Findings } from "../domain/findings.ts"
import {
  ChangesRequested,
  type StepOutcome,
  Success,
} from "../domain/outcomes.ts"
import { sameIgnoringCase } from "../domain/path-containment.ts"
import { Roles } from "../domain/roles.ts"
import type { Sha256 } from "../domain/session.ts"
import {
  type ProjectEvent,
  type RecordedFile,
  RolloutRecorded,
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
} from "../domain/events.ts"
import {
  type FileIntegrity,
  maxBriefBytes,
  type TaskDigestReviews,
  TaskReviewDone,
  TaskReviewIncomplete,
  type TaskReviewShown,
  TaskFilePresent,
  type TaskFileNow,
  TaskStatusReport,
} from "../domain/task-review.ts"
import { type DecodedFindings, usable } from "./step-outcome.ts"
import { rulingsShown, taskRulingsOfPath } from "./task-rulings.ts"

/** One task review as the log holds it: its intent, and its launch and record when they were appended. */
export interface TaskReviewEntry {
  readonly intended: TaskReviewIntended
  readonly launched: Option.Option<TaskReviewLaunched>
  readonly recorded: Option.Option<TaskReviewRecorded>
}

/**
 * The findings a `TaskReviewRecorded` carries (owner ruling 2, as `review`
 * decides its `FindingsRecorded`): the decoded findings when `outcome` is
 * usable for a reviewer (`Success`, with an empty list, or
 * `ChangesRequested`) and the block decoded; none otherwise, so a crashed,
 * rate-limited or unclassified review carries none even when its final
 * message holds a valid block, and an empty list never stands for none.
 */
export const recordedFindings = (
  outcome: StepOutcome,
  decoded: Option.Option<DecodedFindings>,
): Option.Option<Findings> =>
  usable(Roles.Reviewer, outcome)
    ? Option.flatMap(decoded, Result.getSuccess)
    : Option.none()

/**
 * Whether a recorded task review is usable (design "The commands", review
 * I6; dogfood-18 owner rulings 4 and 13): its outcome is `Success`, or
 * `ChangesRequested` with decoded findings, even when the only finding
 * says the review stopped early. `task status`, `session open`'s check
 * and `--settles` all judge a review by this one predicate.
 */
export const usableTaskReview = (recorded: TaskReviewRecorded): boolean =>
  Schema.is(Success)(recorded.outcome) ||
  (Schema.is(ChangesRequested)(recorded.outcome) &&
    Option.isSome(recorded.findings))

/**
 * Whether a brief of `bytes` bytes of UTF-8 fits one argument: at most
 * `maxBriefBytes` (owner ruling 3, step 4; Linux's `MAX_ARG_STRLEN`).
 */
export const briefFits = (bytes: number): boolean => bytes <= maxBriefBytes

/** The NUL byte, which ends a C string and so can be in no argument of a process. */
const nulByte = 0

/**
 * Where the first NUL byte in the brief's UTF-8 `bytes` is, as a byte
 * offset; none when it has none. A brief with one cannot be an argument
 * of Codex's argv (correction 1, finding F3), so the task review refuses
 * it before publishing. In UTF-8 a 0 byte is only ever the NUL character.
 */
export const briefNulOffset = (
  bytes: Iterable<number>,
): Option.Option<number> =>
  Arr.findFirstIndex(bytes, (byte) => byte === nulByte)

/**
 * `text` with every occurrence of the task review's `brief` replaced by
 * `<brief: <briefPath>>`, the path of its published copy (owner ruling
 * R4, F2): the brief holds the task's text, which may be private, and a
 * failure is printed in full to stderr, where a terminal or CI log keeps
 * it, so a failure that would quote the brief names the copy instead. The
 * text is split on the brief and joined, so nothing in the path is read
 * as a replacement pattern.
 */
export const withoutBrief = (
  text: string,
  brief: string,
  briefPath: string,
): string => Arr.join(String.split(text, brief), `<brief: ${briefPath}>`)

/** Every task review in `events`, in the order of their intents, each with its launch and record if any. */
export const taskReviewsIn = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<TaskReviewEntry> => {
  const launches = Arr.filter(events, Schema.is(TaskReviewLaunched))
  const records = Arr.filter(events, Schema.is(TaskReviewRecorded))
  const entryOf = (intended: TaskReviewIntended): TaskReviewEntry => ({
    intended,
    launched: Arr.findFirst(
      launches,
      (launched) => launched.opId === intended.opId,
    ),
    recorded: Arr.findFirst(
      records,
      (recorded) => recorded.opId === intended.opId,
    ),
  })
  return Arr.map(Arr.filter(events, Schema.is(TaskReviewIntended)), entryOf)
}

/**
 * The task reviews in `entries` of `taskPath`, compared with letter case
 * folded (correction 3, finding F1, as dogfood-11's ruling R1 compares
 * contained paths): on a case-insensitive file system `Task.md` and
 * `TASK.md` name one file, and the walk that resolves a path opens
 * nothing, so it keeps the caller's spelling of each existing name. Each
 * entry keeps the spelling it was recorded with. The fold holds on every
 * volume (owner ruling R4, F1): on a case-sensitive one, two distinct
 * files whose paths differ only in letter case share one history, and
 * neither is listed among the other's same-bytes paths. No volume is
 * probed for its case sensitivity.
 */
export const reviewsOfPath = (
  entries: ReadonlyArray<TaskReviewEntry>,
  taskPath: string,
): ReadonlyArray<TaskReviewEntry> =>
  Arr.filter(entries, (entry) =>
    sameIgnoringCase(entry.intended.taskPath, taskPath),
  )

/**
 * Every file task review `entry` published, each with its recorded
 * SHA-256: the task copy, each include copy and the brief from its
 * intent; then, once recorded, the raw output, the handoff, the final
 * message, the findings draft when one was published
 * (correction 2, finding F5) and the rollout copy when one was recorded.
 */
export const taskReviewFiles = (
  entry: TaskReviewEntry,
): ReadonlyArray<RecordedFile> => [
  { path: entry.intended.taskCopy, sha256: entry.intended.taskSha256 },
  ...Arr.map(includesOf(entry.intended), (include): RecordedFile => ({
    path: include.copy,
    sha256: include.sha256,
  })),
  entry.intended.brief,
  ...Option.getOrElse(Option.map(entry.recorded, recordFiles), () => []),
]

/**
 * What `task status` reports for `taskPath` (owner ruling 5): what is at
 * the path `now`, and the reviews of each digest recorded for the path,
 * the current one first, shown even with no review, then each earlier one
 * in the order the log first recorded it. Each review's files are judged
 * by `intact`, which Program answers from the files' digests.
 */
export const taskStatus = (
  events: ReadonlyArray<ProjectEvent>,
  taskPath: string,
  now: TaskFileNow,
  intact: (file: RecordedFile) => boolean,
): TaskStatusReport => {
  const entries = taskReviewsIn(events)
  const ofPath = reviewsOfPath(entries, taskPath)
  const current = currentDigest(now)
  const earlier = Arr.filter(
    Arr.dedupe(Arr.map(ofPath, (entry) => entry.intended.taskSha256)),
    (sha256) => !Option.contains(current, sha256),
  )
  const digestOf = (sha256: Sha256, isCurrent: boolean): TaskDigestReviews => ({
    sha256,
    current: isCurrent,
    reviews: Arr.map(
      Arr.filter(ofPath, (entry) => entry.intended.taskSha256 === sha256),
      (entry) => shown(entry, intact),
    ),
    samePaths: samePathsOf(entries, taskPath, sha256),
  })
  return new TaskStatusReport({
    taskPath,
    now,
    digests: [
      ...Option.toArray(
        Option.map(current, (sha256) => digestOf(sha256, true)),
      ),
      ...Arr.map(earlier, (sha256) => digestOf(sha256, false)),
    ],
    rulings: rulingsShown(taskRulingsOfPath(events, taskPath)),
  })
}

/**
 * An intent's includes, read with `Struct.get`: the lint reserves the
 * property name `includes` for the native array method, and the field's
 * name is the owner's (owner ruling 2).
 */
const includesOf = (intended: TaskReviewIntended) =>
  Struct.get(intended, "includes")

/** The files a task review's record names. */
const recordFiles = (
  recorded: TaskReviewRecorded,
): ReadonlyArray<RecordedFile> => [
  recorded.files.raw,
  recorded.files.handoff,
  recorded.files.lastMessage,
  ...Option.toArray(recorded.files.draft),
  ...rolloutFiles(recorded),
]

/** The rollout copy a record names, when one was recorded. */
const rolloutFiles = (
  recorded: TaskReviewRecorded,
): ReadonlyArray<RecordedFile> =>
  Schema.is(RolloutRecorded)(recorded.rollout)
    ? [
        {
          path: recorded.rollout.rolloutPath,
          sha256: recorded.rollout.rolloutSha256,
        },
      ]
    : []

/** The current file's digest, none when no regular file is at the path. */
const currentDigest = (now: TaskFileNow): Option.Option<Sha256> =>
  Schema.is(TaskFilePresent)(now) ? Option.some(now.sha256) : Option.none()

/** One review as shown: with its record when it has one, incomplete otherwise. */
const shown = (
  entry: TaskReviewEntry,
  intact: (file: RecordedFile) => boolean,
): TaskReviewShown => {
  const files = Arr.map(taskReviewFiles(entry), (file): FileIntegrity => ({
    path: file.path,
    intact: intact(file),
  }))
  const { opId, taskCopy, headRevision, worktree } = entry.intended
  return Option.match(entry.recorded, {
    onNone: () =>
      new TaskReviewIncomplete({
        opId,
        taskCopy,
        headRevision,
        worktree,
        group: Option.map(entry.launched, (launched) => ({
          pgid: launched.pgid,
          leaderStartedAt: launched.leaderStartedAt,
        })),
        files,
      }),
    onSome: (recorded) =>
      new TaskReviewDone({
        opId,
        taskCopy,
        headRevision,
        worktree,
        outcome: recorded.outcome,
        usable: usableTaskReview(recorded),
        findings: Option.map(recorded.findings, (findings) =>
          Arr.length(findings),
        ),
        rollout: recorded.rollout,
        files,
      }),
  })
}

/**
 * Every other recorded task path whose copy had digest `sha256`, each
 * once in its first recorded spelling, in log order; paths are compared
 * with letter case folded, as {@link reviewsOfPath} compares them.
 */
const samePathsOf = (
  entries: ReadonlyArray<TaskReviewEntry>,
  taskPath: string,
  sha256: string,
) =>
  Arr.dedupeWith(
    Arr.map(
      Arr.filter(
        entries,
        (entry) =>
          entry.intended.taskSha256 === sha256 &&
          !sameIgnoringCase(entry.intended.taskPath, taskPath),
      ),
      (entry) => entry.intended.taskPath,
    ),
    sameIgnoringCase,
  )
