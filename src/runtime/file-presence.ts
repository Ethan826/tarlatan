// Whether a regular file is at a path, read without opening, following or
// creating anything (dogfood-14 owner ruling 1; review 2 F3). `next` names
// the newest handoff and the findings draft only when each file exists;
// lstat(2) reads the entry itself, so a link, a directory or a FIFO at the
// path is not a file there, and a path that cannot be read is not one
// either. `entryPresent` answers a different question (whether anything
// may be there, true when in doubt) and stays as it is.
//
// A task review and `task status` read their task and include paths
// through `inspectPath` (dogfood-17 owner rulings 3 and 7; correction 1,
// findings F2 and F4, and the coordinator's ruling R1): the path is
// resolved component by component in file system order, opening nothing
// (correction 2, finding F1), then opened once with
// O_RDONLY | O_NONBLOCK | O_NOFOLLOW, checked with fstat(2) and read
// through that one descriptor, so a FIFO swapped in at any moment can
// neither block the read nor be read. A task review passes the task's path
// a byte cap, which `task status` and include paths do not: a larger file
// fails with `FileTooLarge` on the size fstat reports, before any byte is
// read (dogfood-18a, the owner's ruling R6).
import { Effect, Option } from "effect"
import { lstatSync, readFileSync } from "node:fs"
import type { FileTooLarge, PathUnreadable } from "../domain/worktree-errors.ts"
import {
  type ReadDescriptor,
  readRegularFileThrough,
  readRegularFileWithin,
} from "./regular-file-read.ts"
import { absoluteAsWritten, resolvedTaskPath } from "./task-path-resolution.ts"

/**
 * A path as a task review records it: absolute, every link resolved, and
 * the bytes of the regular file there, read through one descriptor; none
 * when no regular file is there.
 */
export interface InspectedPath {
  readonly path: string
  readonly bytes: Option.Option<Uint8Array>
}

/**
 * Inspects `path` for a task review or `task status` (dogfood-17 owner
 * rulings 3 and 7): made absolute and resolved without opening anything,
 * then read only when a descriptor opened on it is a regular file, so a
 * FIFO, a directory or a missing file is reported and never read. Fails
 * with `PathUnreadable` when the resolved path cannot be opened for any
 * reason but that no regular file is there. Given `maxBytes`, fails with
 * `FileTooLarge` when the regular file there holds more, judged on the
 * size fstat reports before any byte is read (the owner's ruling R6);
 * without it, a file of any size is read.
 */
export type InspectPath = (
  path: string,
  maxBytes?: number,
) => Effect.Effect<InspectedPath, PathUnreadable | FileTooLarge>

/**
 * True only when lstat(2) finds a regular file at `path`; false when
 * nothing is there, when the entry is a link, a directory or anything
 * else, and when lstat fails, such as for a path through a regular file.
 * Never fails.
 */
export const regularFilePresent = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.exists(
      Option.flatMap(
        Option.liftThrowable(() =>
          lstatSync(path, { throwIfNoEntry: false }),
        )(),
        Option.fromNullishOr,
      ),
      (entry) => entry.isFile(),
    ),
  )

/**
 * The production {@link InspectPath} (coordinator's ruling R1 on
 * correction 1). The path, made absolute against the working directory
 * without normalizing it, is resolved by {@link resolvedTaskPath}, which
 * calls only lstat(2) and readlink(2): Bun's `realpathSync` opens its
 * path, and opening a FIFO blocks (Runtime README, test-launch-files.ts).
 * The resolved path is then opened with O_RDONLY | O_NONBLOCK |
 * O_NOFOLLOW, which neither blocks on a FIFO nor follows a link swapped
 * in, the descriptor is checked with fstat(2), and only a regular file is
 * read, through that descriptor.
 */
export const inspectPath: InspectPath = (path, maxBytes) =>
  inspectPathWith(readFileSync)(path, maxBytes)

/**
 * {@link inspectPath} with every read through `readDescriptor`, so a
 * test can see that a file over `maxBytes` is never read (the owner's
 * ruling R6) and see any uncapped read; a read without a cap is
 * `readRegularFile`'s, as before.
 */
export const inspectPathWith =
  (readDescriptor: ReadDescriptor): InspectPath =>
  (path, maxBytes) =>
    Effect.suspend(() => {
      const resolved = resolvedTaskPath(absoluteAsWritten(path))
      const read =
        maxBytes === undefined
          ? readRegularFileThrough(readDescriptor)(resolved)
          : readRegularFileWithin(readDescriptor)(resolved, maxBytes)
      return Effect.map(read, (bytes) => ({ path: resolved, bytes }))
    })

/** Reads nothing from the descriptor it is given; its bytes are empty. */
const nothingRead: ReadDescriptor = () => new Uint8Array(0)

/**
 * {@link inspectPath} without the read: the path is made absolute,
 * resolved, opened and judged with fstat(2) exactly as `inspectPath`
 * does, and the descriptor is closed with no byte read, so a regular file
 * is reported with empty bytes and anything else with none. `task ruling
 * add` checks its task path this way before it settles its target and
 * takes the lock, and reads the file only under the lock (finding F1 of
 * review mxalsemq-oobj49).
 */
export const inspectPathUnread: InspectPath = inspectPathWith(nothingRead)
