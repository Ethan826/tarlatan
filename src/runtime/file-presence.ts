// Whether a regular file is at a path, read without opening, following or
// creating anything (dogfood-14 owner ruling 1; review 2 F3). `next` names
// the newest handoff and the findings draft only when each file exists;
// lstat(2) reads the entry itself, so a link, a directory or a FIFO at the
// path is not a file there, and a path that cannot be read is not one
// either. `entryPresent` answers a different question (whether anything
// may be there, true when in doubt) and stays as it is.
import { Effect, Option } from "effect"
import { lstatSync } from "node:fs"

/**
 * True only when lstat(2) finds a regular file at `path`; false when
 * nothing is there, when the entry is a link, a directory or anything
 * else, and when lstat fails, such as for a path through a regular file.
 * Never fails.
 */
export const regularFilePresent = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.exists(
      Option.flatMap(Option.liftThrowable(() => lstatSync(path, { throwIfNoEntry: false }))(), Option.fromNullishOr),
      (entry) => entry.isFile(),
    ),
  )
