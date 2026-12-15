// The state directory as `tl account` reads it for findings copies
// (dogfood-40b2 ruling 1): the names directly in it, read with readdir(3),
// and whether the entry at a path is a regular file, judged by lstat(2)
// alone, which opens and follows nothing, as `status` judges an incomplete
// review's findings file (file-presence.ts). A link, a FIFO or anything
// else is not one, so it is skipped unread; a regular file's bytes are read
// through regular-file-read.ts, which never blocks and never follows a
// link, so an entry swapped in after lstat is not read either. Each
// failure keeps its path and the reason the platform gave.
import { Effect } from "effect"
import { lstatSync, readdirSync } from "node:fs"
import { PathUnreadable } from "../domain/worktree-errors.ts"
import { reasonOf } from "./thrown-reason.ts"

/**
 * The names directly in `directory`, without `.` and `..`, in the order
 * readdir gives them; `PathUnreadable` when it cannot be listed.
 */
export const listNames = (
  directory: string,
): Effect.Effect<ReadonlyArray<string>, PathUnreadable> =>
  Effect.try({
    try: () => readdirSync(directory),
    catch: unreadableAt(directory),
  })

/**
 * Whether lstat(2) finds a regular file at `path`: false for a link, a
 * FIFO, a directory or anything else; `PathUnreadable` when lstat fails.
 */
export const regularFileAt = (
  path: string,
): Effect.Effect<boolean, PathUnreadable> =>
  Effect.try({
    try: () => lstatSync(path).isFile(),
    catch: unreadableAt(path),
  })

/** What a platform call at `path` threw, as `PathUnreadable`. */
const unreadableAt =
  (path: string) =>
  (cause: unknown): PathUnreadable =>
    new PathUnreadable({ path, reason: reasonOf(cause) })
