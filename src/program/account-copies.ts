// The findings copies `tl account` reads (dogfood-40b2 ruling 1): every
// regular file directly in the state directory whose name holds `findings`
// and ends `.md`, the drafts and incomplete-findings files among them and
// every legacy name, read once and keyed by the SHA-256 of its bytes. A
// file's name is never trusted: a correction's copy is the file whose
// bytes hash to its approved digest. Only regular files are candidates,
// judged by lstat; a link, a FIFO or anything else is skipped unread. A
// directory that cannot be listed, or a candidate that cannot be read, is
// a problem the account names, never a silent skip; so is a candidate
// lstat found regular that is gone or replaced when opened.
import {
  Array as Arr,
  Effect,
  HashMap,
  Option,
  Order,
  Result,
  String as Str,
} from "effect"
import { CandidateUnreadable } from "../domain/account-justification.ts"
import { PathUnreadable } from "../domain/worktree-errors.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"

/**
 * What the account reads of the state directory: the names in a
 * directory, whether lstat finds a regular file at a path, and a regular
 * file's bytes, read without blocking or following a link (none when no
 * regular file is there).
 */
export interface AccountStateFiles {
  /** The names directly in `directory`. */
  readonly listNames: (
    directory: string,
  ) => Effect.Effect<ReadonlyArray<string>, PathUnreadable>
  /** Whether lstat finds a regular file at `path`. */
  readonly regularFileAt: (
    path: string,
  ) => Effect.Effect<boolean, PathUnreadable>
  /** The bytes of the regular file at `path`; none for anything else. */
  readonly readRegularFile: (
    path: string,
  ) => Effect.Effect<Option.Option<Uint8Array>, PathUnreadable>
}

/** A candidate copy read: where it is and its bytes. */
export interface FoundCopy {
  readonly path: string
  readonly bytes: Uint8Array
}

/**
 * The candidates read: the first in name order for each digest, and each
 * problem met listing the directory or reading a candidate.
 */
export interface FoundCopies {
  readonly byDigest: HashMap.HashMap<string, FoundCopy>
  readonly problems: ReadonlyArray<CandidateUnreadable>
}

/** What a candidate's name holds. */
const findingsWord = "findings"

/** What a candidate's name ends with. */
const markdownSuffix = ".md"

/** No candidate read yet. */
const noCopies = (): FoundCopies => ({
  byDigest: HashMap.empty(),
  problems: Arr.empty(),
})

/**
 * Whether a name in the state directory names a candidate copy: it holds
 * `findings` and ends `.md`.
 */
export const isCandidateName = (name: string): boolean =>
  Str.includes(findingsWord)(name) && Str.endsWith(markdownSuffix)(name)

/**
 * Every candidate copy directly in `stateDir`, in name order, read through
 * `files` (see the module comment). Never fails: a failure is a problem.
 */
export const foundCopies = (
  files: AccountStateFiles,
  stateDir: string,
): Effect.Effect<FoundCopies> =>
  Effect.flatMap(Effect.result(files.listNames(stateDir)), (listed) =>
    Result.match(listed, {
      onFailure: (failed) =>
        Effect.succeed({ ...noCopies(), problems: [problemOf(failed)] }),
      onSuccess: (names) =>
        Effect.reduce(
          candidatesIn(stateDir, names),
          noCopies,
          candidateStep(files),
        ),
    }),
  )

/** A copy's bytes by `digest`, when a candidate holds them. */
export const copyWithDigest = (
  found: FoundCopies,
  digest: string,
): Option.Option<FoundCopy> => HashMap.get(found.byDigest, digest)

/** The candidates' paths among `names`, in name order. */
const candidatesIn = (
  stateDir: string,
  names: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Arr.map(
    Arr.sort(Arr.filter(names, isCandidateName), Order.String),
    pathIn(stateDir),
  )

/** The path of `name` in `directory`. */
const pathIn =
  (directory: string) =>
  (name: string): string =>
    `${directory}/${name}`

/** The candidates after one more: read, skipped, or a problem. */
const candidateStep =
  (files: AccountStateFiles) =>
  (found: FoundCopies, path: string): Effect.Effect<FoundCopies> =>
    Effect.map(Effect.result(candidateRead(files, path)), (read) =>
      Result.match(read, {
        onFailure: (failed) => ({
          ...found,
          problems: Arr.append(found.problems, problemOf(failed)),
        }),
        onSuccess: (bytes) =>
          Option.match(bytes, {
            onNone: () => found,
            onSome: (held) => withCopy(found, { path, bytes: held }),
          }),
      }),
    )

/**
 * Why a candidate lstat found regular is a problem when the open found no
 * regular file there: it was removed or replaced in between.
 */
export const goneSinceListed =
  "it was a regular file when listed, and none when opened"

/**
 * A candidate's bytes when lstat finds a regular file at `path`; none,
 * unread, for anything else. A candidate lstat found regular and the read
 * then found none of is a failure, never a skip (review mxncve6r-hqjbjs
 * F3).
 */
const candidateRead = (
  files: AccountStateFiles,
  path: string,
): Effect.Effect<Option.Option<Uint8Array>, PathUnreadable> =>
  Effect.flatMap(files.regularFileAt(path), (regular) =>
    regular
      ? Effect.flatMap(files.readRegularFile(path), (bytes) =>
          Option.match(bytes, {
            onNone: () => Effect.fail(goneAt(path)),
            onSome: (held) => Effect.succeed(Option.some(held)),
          }),
        )
      : Effect.succeed(Option.none<Uint8Array>()),
  )

/** The failure of a candidate at `path` gone since lstat found it. */
const goneAt = (path: string): PathUnreadable =>
  new PathUnreadable({ path, reason: goneSinceListed })

/** The candidates with `copy`, unless one earlier holds the same bytes. */
const withCopy = (found: FoundCopies, copy: FoundCopy): FoundCopies => {
  const digest = sha256Of(copy.bytes)
  return HashMap.has(found.byDigest, digest)
    ? found
    : { ...found, byDigest: HashMap.set(found.byDigest, digest, copy) }
}

/** A failed listing or read as the problem the account names. */
const problemOf = (failed: PathUnreadable): CandidateUnreadable =>
  new CandidateUnreadable({ path: failed.path, detail: failed.reason })
