// The disk implementation of the two calls the launch's real-path walk uses.
import { Option } from "effect"
import { lstatSync, readlinkSync } from "node:fs"
import type { EntryKind, PathResolution } from "./launch-path-resolution.ts"
import { strictUtf8 } from "./strict-utf8.ts"

/**
 * The file system as {@link runtime/launch-path-resolution!resolvedPathWith}
 * reads it: lstat and readlink, neither throwing.
 */
export const diskResolution: PathResolution = {
  kindOf: (path) =>
    Option.map(
      Option.flatMap(
        Option.liftThrowable(() =>
          lstatSync(path, { throwIfNoEntry: false }),
        )(),
        Option.fromNullishOr,
      ),
      kindOfEntry,
    ),
  linkText: (path) =>
    Option.flatMap(
      Option.liftThrowable(() => readlinkSync(path, { encoding: "buffer" }))(),
      strictUtf8,
    ),
}

/** The kind of an entry lstat read. */
const kindOfEntry = (entry: {
  isSymbolicLink(): boolean
  isDirectory(): boolean
  isFile(): boolean
}): EntryKind => ({
  link: entry.isSymbolicLink(),
  directory: entry.isDirectory(),
  file: entry.isFile(),
})
