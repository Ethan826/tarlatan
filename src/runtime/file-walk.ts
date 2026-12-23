// The walk of a directory tree for its files (dogfood-9 owner ruling 8):
// the reviewer's `CODEX_HOME/sessions`, whose date directories are named
// in local time, so the whole tree is walked rather than one day's
// directory guessed. `readdir` lists each directory and `lstat` gives each
// entry's kind without following a link: a directory that is not a link
// is walked, a regular file is listed, and anything else (a link, a
// socket) is passed over. Nothing is opened, read or changed.
import { Array as Arr, Effect, Predicate, Schema } from "effect"
import { lstatSync, readdirSync } from "node:fs"

/**
 * The tree under `root` could not be walked; `reason` is the error's message.
 */
export class FilesUnwalked extends Schema.TaggedError<FilesUnwalked>()(
  "FilesUnwalked",
  {
    root: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * Lists every regular file under `root`, as `root` joined with its
 * relative path, in no promised order; none when nothing is at `root`,
 * and none when `root` is itself a link, which is not followed.
 * Program receives {@link walkFiles}; a test may inject another.
 */
export type WalkFiles = (
  root: string,
) => Effect.Effect<ReadonlyArray<string>, FilesUnwalked>

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

/** The production walk over the local file system; see {@link WalkFiles}. */
export const walkFiles: WalkFiles = (root) =>
  Effect.flatMap(rootPresent(root), (present) =>
    present
      ? attempt(root, () => filesAt(root))
      : Effect.succeed<ReadonlyArray<string>>(Arr.empty()),
  )

/**
 * Whether anything is at `root`; fails when `lstat` fails for another reason.
 */
const rootPresent = (root: string): Effect.Effect<boolean, FilesUnwalked> =>
  Effect.try({ try: () => lstatSync(root), catch: (cause) => cause }).pipe(
    Effect.as(true),
    Effect.catch((cause) =>
      isMissing(cause)
        ? Effect.succeed(false)
        : Effect.fail(new FilesUnwalked({ root, reason: reasonOf(cause) })),
    ),
  )

/** Runs a file call, turning what it throws into {@link FilesUnwalked}. */
const attempt = <A>(
  root: string,
  call: () => A,
): Effect.Effect<A, FilesUnwalked> =>
  Effect.try({
    try: call,
    catch: (cause) => new FilesUnwalked({ root, reason: reasonOf(cause) }),
  })

/** Every regular file below `directory`; throws as `readdir` and `lstat` do. */
const filesUnder = (directory: string): ReadonlyArray<string> =>
  Arr.flatMap(readdirSync(directory), filesIn(directory))

/** The regular files at the entry `name` of `directory`. */
const filesIn =
  (directory: string) =>
  (name: string): ReadonlyArray<string> =>
    filesAt(`${directory}/${name}`)

/**
 * The regular files at `path`: itself when it is one, those below it when it is
 * a directory that is not a link.
 */
const filesAt = (path: string): ReadonlyArray<string> => {
  const entry = lstatSync(path)
  if (entry.isDirectory() && !entry.isSymbolicLink()) return filesUnder(path)
  return entry.isFile() ? [path] : Arr.empty()
}

/** Whether a thrown value is `lstat`'s report that nothing is at the path. */
const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === missingCode

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
