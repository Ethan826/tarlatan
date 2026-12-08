// The ignored untracked paths with a protected component, and what is at
// each (Codex editing design, D2; review finding R1 of 2026-12-08). The
// snapshots stage with the standard exclusions, so an ignored file never
// reaches a tree; the end-of-step check lists these paths before and after
// an editing attempt and compares their digests. The listing is `git
// ls-files -z --others --ignored --exclude-standard` restricted by
// pathspecs to protected names at any depth, ignoring letter case, so git
// prints only those paths, though it still walks every ignored directory.
// Each entry is read with `lstat`: a link by its text, never followed; a
// regular file by its bytes through `readRegularFile`, which never blocks
// on a FIFO swapped in.
import { Array as Arr, Effect, Option } from "effect"
import { lstatSync, readlinkSync } from "node:fs"
import { protectedNames } from "../domain/protected-names.ts"
import { PathUnreadable } from "../domain/worktree-errors.ts"
import { isMissing, reasonOf } from "./codex-home-entry.ts"
import { readRegularFile } from "./regular-file-read.ts"
import { sha256Of } from "./state-file-publish.ts"

/** The pathspec magic: a glob, compared without letter case. */
const pathspecMagic = ":(glob,icase)"

/**
 * The two pathspecs of one protected name: the name itself at any depth,
 * and anything below a directory of that name.
 */
const pathspecsOf = (name: string): ReadonlyArray<string> => [
  `${pathspecMagic}**/${name}`,
  `${pathspecMagic}**/${name}/**`,
]

/**
 * `git ls-files -z --others --ignored --exclude-standard` over the
 * protected names: every ignored untracked file one of whose components
 * is a protected name, NUL-terminated, relative to the worktree's root.
 */
export const ignoredProtectedArgs: ReadonlyArray<string> = [
  "ls-files",
  "-z",
  "--others",
  "--ignored",
  "--exclude-standard",
  "--",
  ...Arr.flatMap(protectedNames, pathspecsOf),
]

/** The digest of an entry that is gone. */
const absentDigest = "absent"

/** The digest of an entry that is neither a link nor a regular file. */
const otherDigest = "other"

/** What `lstat` reads of one entry. */
type Stats = ReturnType<typeof lstatSync>

/**
 * What is at `path`, without following a link: `link <sha256 of its
 * text>` for a link, `file <sha256>` for a regular file, `absent` when
 * nothing is there and `other` for any other kind. Fails with
 * `PathUnreadable` when `lstat` or the read fails for any reason but a
 * missing path.
 */
export const entryDigest = (
  path: string,
): Effect.Effect<string, PathUnreadable> =>
  Effect.flatMap(lstatOf(path), (found) =>
    Option.match(found, {
      onNone: () => Effect.succeed(absentDigest),
      onSome: (stats) => digestOf(path, stats),
    }),
  )

/** `lstat` of `path`: none when nothing is there. */
const lstatOf = (path: string) =>
  Effect.catch(
    Effect.try({
      try: () => Option.some(lstatSync(path)),
      catch: (cause) => cause,
    }),
    (cause) =>
      isMissing(cause)
        ? Effect.succeed(Option.none<Stats>())
        : Effect.fail(unreadableAt(path, cause)),
  )

/** The digest of the entry at `path` that `lstat` read as `stats`. */
const digestOf = (path: string, stats: Stats) =>
  stats.isSymbolicLink()
    ? linkDigest(path)
    : stats.isFile()
      ? fileDigest(path)
      : Effect.succeed(otherDigest)

/** A link's digest: its text, read as raw bytes and never followed. */
const linkDigest = (path: string) =>
  Effect.try({
    try: () => `link ${sha256Of(readlinkSync(path, { encoding: "buffer" }))}`,
    catch: (cause) => unreadableAt(path, cause),
  })

/** A regular file's digest; `other` when the entry changed kind meanwhile. */
const fileDigest = (path: string) =>
  Effect.map(readRegularFile(path), (bytes) =>
    Option.match(bytes, {
      onNone: () => otherDigest,
      onSome: (read) => `file ${sha256Of(read)}`,
    }),
  )

/** The failure to read `path`, with the thrown value's message. */
const unreadableAt = (path: string, cause: unknown) =>
  new PathUnreadable({ path, reason: reasonOf(cause) })
