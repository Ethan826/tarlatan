// `task status <task file>` (dogfood-17 owner ruling 5): read-only, like
// `status`. It resolves and reads the path as `task review` does, through
// one descriptor that never blocks on a FIFO, following a link whose
// target is gone to the path it reached (correction 1, F4), reads the
// log, hashes the file now at the path when a regular file is there, and
// judges every file the path's reviews published by its recorded SHA-256,
// as `status` judges reports. Each recorded file is read once through
// `readRegularFile`, which never blocks and never follows a link, so a
// recorded file replaced by a FIFO, a link or a directory is shown as
// changed and never hangs the command (correction 3, finding F2). The
// path's reviews are found with letter case folded (correction 3, F1).
// Features builds the report; Format renders it. It takes no lock,
// appends nothing, publishes nothing and launches nothing.
import { Array as Arr, Effect, Option } from "effect"
import type { ProjectLog, RecordedFile } from "../domain/events.ts"
import { Sha256 } from "../domain/session.ts"
import {
  TaskFileAbsent,
  type TaskFileNow,
  TaskFilePresent,
} from "../domain/task-status.ts"
import { taskStatus } from "../features/task-review.ts"
import {
  reviewsOfPath,
  taskReviewFiles,
  taskReviewsIn,
} from "../features/task-review-log.ts"
import type { InspectPath } from "../runtime/file-presence.ts"
import type { ReadRegularFile } from "../runtime/regular-file-read.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { readLog } from "./command-start.ts"

/**
 * What `task status` reads: the log, recorded files by a read that never
 * blocks, and the path inspection; nothing that writes.
 */
export interface TaskStatusContext {
  readonly capabilities: {
    readonly log: Pick<ProjectLog, "readFrom">
    readonly readRegularFile: ReadRegularFile
    readonly inspectPath: InspectPath
  }
}

/** One recorded file and whether it is there with its recorded SHA-256. */
interface JudgedFile {
  readonly file: RecordedFile
  readonly intact: boolean
}

/**
 * The `task status` report for `taskFile` (see the module comment). Fails
 * when the log cannot be read or the path cannot be opened for any reason
 * but that no regular file is there; a missing file is reported as absent.
 */
export const taskStatusOf = (context: TaskStatusContext, taskFile: string) =>
  Effect.gen(function* () {
    const inspected = yield* context.capabilities.inspectPath(taskFile)
    const read = yield* readLog(context.capabilities.log)
    const now = Option.match(inspected.bytes, {
      onNone: (): TaskFileNow => new TaskFileAbsent(),
      onSome: (bytes): TaskFileNow =>
        new TaskFilePresent({ sha256: Sha256.make(sha256Of(bytes)) }),
    })
    const ofPath = reviewsOfPath(taskReviewsIn(read.events), inspected.path)
    const judge = (file: RecordedFile) =>
      Effect.map(
        regularIntact(context.capabilities.readRegularFile, file),
        (intact): JudgedFile => ({ file, intact }),
      )
    const judged = yield* Effect.forEach(
      Arr.flatMap(ofPath, taskReviewFiles),
      judge,
    )
    return taskStatus(read.events, inspected.path, now, intactIn(judged))
  })

/**
 * Whether a regular file with `file`'s recorded SHA-256 is at its path,
 * read through `readRegularFile`; nothing there, anything but a regular
 * file, and a file that cannot be read are each not intact.
 */
const regularIntact = (readRegular: ReadRegularFile, file: RecordedFile) =>
  Effect.match(readRegular(file.path), {
    onFailure: () => false,
    onSuccess: (bytes) =>
      Option.exists(bytes, (found) => sha256Of(found) === file.sha256),
  })

/**
 * Whether `file` was judged intact: the same path with the same recorded
 * digest.
 */
const intactIn = (judged: ReadonlyArray<JudgedFile>) => (file: RecordedFile) =>
  Arr.some(
    judged,
    (each) =>
      each.intact &&
      each.file.path === file.path &&
      each.file.sha256 === file.sha256,
  )
