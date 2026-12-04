// Shared steps of the `task status` tests: a digest, the status of a path and
// the reviews of a path.
// Split from task-status.test.ts; its full header is in
// task-status-reviews.test.ts.
import { Array as Arr } from "effect"
import { readFileSync } from "node:fs"
import { Sha256 } from "../../src/domain/session.ts"
import { type TaskStatusReport } from "../../src/domain/task-status.ts"
import { taskStatusOf } from "../../src/program/task-status.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { type Harness } from "./session-harness-types.ts"
import { statusContext } from "./task-review-fixtures.ts"

/** The digest of `path`'s bytes now. */
export const digestOf = (path: string) =>
  Sha256.make(sha256Of(readFileSync(path)))

/** `task status` of the harness's task file. */
export const statusOf = (
  harness: Harness,
  taskFile: string = harness.taskFile,
) => taskStatusOf(statusContext(harness), taskFile)

/** The reviews shown under each digest, in order. */
export const reviewsOf = (report: TaskStatusReport) =>
  Arr.flatMap(report.digests, (digest) => digest.reviews)
