// What a task review decides (dogfood-17 owner rulings 2, 3 and 5): which
// findings its record carries, whether its brief fits one argument, which
// task reviews the log holds and which files each published, and what
// `task status` reports for a task path. Pure; Program reads the log and
// the files and passes in what it found.
import { Array as Arr, Option, Schema } from "effect"
import { sameIgnoringCase } from "../domain/path-containment.ts"
import type { Sha256 } from "../domain/session.ts"
import {
  type ProjectEvent,
  type RecordedFile,
  TaskReviewRecorded,
} from "../domain/events.ts"
import {
  type FileIntegrity,
  type TaskDigestReviews,
  TaskReviewDone,
  TaskReviewIncomplete,
  type TaskReviewShown,
  TaskFilePresent,
  type TaskFileNow,
  TaskStatusReport,
} from "../domain/task-review.ts"
import { rulingsShown, taskRulingsOfPath } from "./task-rulings.ts"
import {
  type TaskReviewEntry,
  usableTaskReview,
  taskReviewsIn,
  reviewsOfPath,
  taskReviewFiles,
} from "./task-review-log.ts"
export {
  recordedFindings,
  usableTaskReview,
  briefFits,
  briefNulOffset,
  withoutBrief,
  taskReviewsIn,
  reviewsOfPath,
  taskReviewFiles,
} from "./task-review-log.ts"
export type { TaskReviewEntry } from "./task-review-log.ts"

/**
 * The reviews of one digest of the path, flagged `current` when the file
 * at the path has that digest now, with the other paths that share it.
 */
const digestOf = (
  entries: ReadonlyArray<TaskReviewEntry>,
  taskPath: string,
  sha256: Sha256,
  isCurrent: boolean,
  intact: (file: RecordedFile) => boolean,
): TaskDigestReviews => ({
  sha256,
  current: isCurrent,
  reviews: Arr.map(
    Arr.filter(
      reviewsOfPath(entries, taskPath),
      (entry) => entry.intended.taskSha256 === sha256,
    ),
    (entry) => shown(entry, intact),
  ),
  samePaths: samePathsOf(entries, taskPath, sha256),
})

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
  return new TaskStatusReport({
    taskPath,
    now,
    digests: [
      ...Option.toArray(
        Option.map(current, (sha256) =>
          digestOf(entries, taskPath, sha256, true, intact),
        ),
      ),
      ...Arr.map(earlier, (sha256) =>
        digestOf(entries, taskPath, sha256, false, intact),
      ),
    ],
    rulings: rulingsShown(taskRulingsOfPath(events, taskPath)),
  })
}

/** The current file's digest, none when no regular file is at the path. */
const currentDigest = (now: TaskFileNow): Option.Option<Sha256> =>
  Schema.is(TaskFilePresent)(now) ? Option.some(now.sha256) : Option.none()

/**
 * One review as shown: with its record when it has one, incomplete otherwise.
 */
const shown = (
  entry: TaskReviewEntry,
  intact: (file: RecordedFile) => boolean,
): TaskReviewShown => {
  const files = Arr.map(taskReviewFiles(entry), (file): FileIntegrity => ({
    path: file.path,
    intact: intact(file),
  }))
  return Option.match(entry.recorded, {
    onNone: () => incompleteShown(entry, files),
    onSome: (recorded) => doneShown(entry, recorded, files),
  })
}

/** A review with no record, shown with its launch group when it has one. */
const incompleteShown = (
  entry: TaskReviewEntry,
  files: ReadonlyArray<FileIntegrity>,
): TaskReviewShown => {
  const { opId, taskCopy, headRevision, worktree } = entry.intended
  return new TaskReviewIncomplete({
    opId,
    taskCopy,
    headRevision,
    worktree,
    group: Option.map(entry.launched, (launched) => ({
      pgid: launched.pgid,
      leaderStartedAt: launched.leaderStartedAt,
    })),
    files,
  })
}

/** A review with its record, shown with its outcome and findings count. */
const doneShown = (
  entry: TaskReviewEntry,
  recorded: TaskReviewRecorded,
  files: ReadonlyArray<FileIntegrity>,
): TaskReviewShown => {
  const { opId, taskCopy, headRevision, worktree } = entry.intended
  return new TaskReviewDone({
    opId,
    taskCopy,
    headRevision,
    worktree,
    outcome: recorded.outcome,
    usable: usableTaskReview(recorded),
    findings: Option.map(recorded.findings, (findings) => Arr.length(findings)),
    rollout: recorded.rollout,
    files,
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
