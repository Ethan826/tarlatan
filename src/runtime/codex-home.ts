// The reviewer's Codex home on disk (dogfood-9 owner rulings 4 and 5):
// what is at `codex-home`, `home/`, `codex/` and the login
// `codex/auth.json`, each read with `lstat` so a link at the path is seen
// and not followed, and which forbidden entries are there. `lstat`
// follows a link above the path, so a path is inspected only when every
// directory above it inside the home is a real directory, not a link
// (finding F2); under anything else it reads as unchecked and its
// forbidden entries are not looked for. The mode keeps the set-user-id,
// set-group-id and sticky bits (finding F4), and the kind tells a regular
// file from a FIFO, socket or device (finding F3); the link count shows a
// file another path also names. Creation of a missing
// directory reuses git's home creation (mode 0700, set again so the
// umask cannot change it). A forbidden entry whose `lstat` fails with
// anything but ENOENT is reported as uninspected, with the failure, not
// as present (finding D9-REVIEW-8). The `lstat` is injected, so a test can
// make it fail as an unprivileged user's would whatever the privileges
// of the user running it (finding D9-REVIEW-13). Nothing here removes, empties, moves
// or changes an existing entry, and the login file is never opened.
import {
  Array as Arr,
  Effect,
  Match,
  Option,
  Predicate,
  Result,
  Schema,
} from "effect"
import { lstatSync } from "node:fs"
import { userInfo } from "node:os"
import {
  codexConfigForbidden,
  codexConfigHomeName,
  CodexEntryFound,
  type CodexEntryReading,
  CodexEntryUnchecked,
  CodexEntryUninspected,
  CodexHomeReading,
  codexLoginName,
  codexUserForbidden,
  codexUserHomeName,
} from "../domain/codex-home.ts"
import { HomeAbsent, HomeUnreadable } from "../domain/git-home.ts"

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

/** The mode bits of st_mode: permissions with set-user-id, set-group-id and sticky. */
const modeBits = 0o7777

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** What `lstat` reads of one entry. */
export type Stats = ReturnType<typeof lstatSync>

/**
 * Reads the entry at a path without following a link at the path, and
 * fails with what `lstat` throws, whose `code` and `message` are read.
 * Production passes {@link localLstat}; a test may pass one that fails as
 * an unprivileged user's would (review D9-REVIEW-13).
 */
export type Lstat = (path: string) => Effect.Effect<Stats, unknown>

/** The file system's own `lstat`. */
export const localLstat: Lstat = (path) =>
  Effect.try({ try: () => lstatSync(path), catch: (cause) => cause })

/**
 * What is at the Codex home `root` (see the module comment), every entry
 * read with `lstat`: `root`, then `home/` and `codex/` under it, then the
 * login under `codex/`, and the forbidden entries under `codex/` and
 * then under `home/`, each looked for only under a real directory. Never
 * fails.
 */
export const readCodexHomeWith =
  (lstat: Lstat) =>
  (root: string): Effect.Effect<CodexHomeReading> =>
    Effect.gen(function* () {
      const readUnder = readUnderWith(lstat)
      const forbiddenUnder = forbiddenUnderWith(lstat)
      const rootReading = yield* readEntry(lstat, root)
      const homePath = `${root}/${codexUserHomeName}`
      const codexPath = `${root}/${codexConfigHomeName}`
      const home = yield* readUnder(rootReading, homePath)
      const codex = yield* readUnder(rootReading, codexPath)
      const forbidden = Arr.appendAll(
        yield* forbiddenUnder(
          codex,
          codexPath,
          codexConfigHomeName,
          codexConfigForbidden,
        ),
        yield* forbiddenUnder(
          home,
          homePath,
          codexUserHomeName,
          codexUserForbidden,
        ),
      )
      return new CodexHomeReading({
        root: rootReading,
        home,
        codex,
        login: yield* readUnder(codex, `${codexPath}/${codexLoginName}`),
        planted: Arr.getSuccesses(forbidden),
        uninspected: Arr.getFailures(forbidden),
      })
    })

/** What is at the Codex home `root`, read with the file system's own `lstat`; see {@link readCodexHomeWith}. */
export const readCodexHome: (root: string) => Effect.Effect<CodexHomeReading> =
  readCodexHomeWith(localLstat)

/**
 * What `lstat` showed of one forbidden entry: its label when an entry is
 * there, or why its presence could not be ruled out.
 */
type ForbiddenFinding = Result.Result<string, CodexEntryUninspected>

/**
 * What is at `path`, read with `lstat`: nothing (ENOENT), the entry, or
 * {@link HomeUnreadable} for any other error. Never fails.
 */
const readEntry = (
  lstat: Lstat,
  path: string,
): Effect.Effect<CodexEntryReading> =>
  Effect.catch(
    Effect.flatMap(lstat(path), (entry) =>
      Effect.try({
        try: (): CodexEntryReading => foundAt(entry),
        catch: (cause) => cause,
      }),
    ),
    (cause) =>
      Effect.succeed(
        isMissing(cause)
          ? new HomeAbsent()
          : new HomeUnreadable({ reason: reasonOf(cause) }),
      ),
  )

/**
 * What is at `path`, whose directory read as `parent`: read only when
 * that directory is a real one; absent when it is absent; unchecked
 * otherwise, so no link above `path` is followed. Never fails.
 */
const readUnderWith =
  (lstat: Lstat) =>
  (parent: CodexEntryReading, path: string): Effect.Effect<CodexEntryReading> =>
    Match.valueTags(parent, {
      CodexEntryFound: (found) =>
        isRealDirectory(found) ? readEntry(lstat, path) : unchecked,
      HomeAbsent: () => Effect.succeed<CodexEntryReading>(new HomeAbsent()),
      HomeUnreadable: () => unchecked,
      CodexEntryUnchecked: () => unchecked,
    })

/** A path not inspected, since a directory above it is not a real one. */
const unchecked: Effect.Effect<CodexEntryReading> = Effect.succeed(
  new CodexEntryUnchecked(),
)

/**
 * What is known of the forbidden `names` in the directory at `path`,
 * which read as `parent`, each named `label/name`: those found and those
 * that could not be inspected, in the order of `names`; none when the
 * directory is not a real one, since nothing under it is inspected.
 * Never fails.
 */
const forbiddenUnderWith =
  (lstat: Lstat) =>
  (
    parent: CodexEntryReading,
    path: string,
    label: string,
    names: ReadonlyArray<string>,
  ): Effect.Effect<ReadonlyArray<ForbiddenFinding>> =>
    isInspectable(parent)
      ? Effect.map(
          Effect.forEach(names, findingIn(lstat, path, label)),
          Arr.getSomes,
        )
      : Effect.succeed([])

/** Whether a reading is a directory whose entries may be inspected: found, real, not a link. */
const isInspectable = (reading: CodexEntryReading): boolean =>
  Schema.is(CodexEntryFound)(reading) && isRealDirectory(reading)

/** Whether a found entry is a directory and not a link. */
const isRealDirectory = (found: CodexEntryFound): boolean =>
  found.directory && !found.link

/** `name` with the directory's label in front. */
const prefixedWith =
  (label: string) =>
  (name: string): string =>
    `${label}/${name}`

/**
 * What `lstat` shows of `name` in the directory `path`: nothing when it
 * reports ENOENT, the label `label/name` when it finds an entry, and the
 * entry as uninspected, with the failure, when it fails otherwise, so
 * neither presence nor absence is claimed. Never fails.
 */
const findingIn =
  (lstat: Lstat, path: string, label: string) =>
  (name: string): Effect.Effect<Option.Option<ForbiddenFinding>> =>
    Effect.match(lstat(`${path}/${name}`), {
      onSuccess: () => Option.some(Result.succeed(prefixedWith(label)(name))),
      onFailure: (cause) =>
        isMissing(cause)
          ? Option.none()
          : Option.some(uninspectedAs(label, name, cause)),
    })

/** The finding for `label/name`, whose `lstat` failed with `cause`. */
const uninspectedAs = (
  label: string,
  name: string,
  cause: unknown,
): ForbiddenFinding =>
  Result.fail(
    new CodexEntryUninspected({
      entry: prefixedWith(label)(name),
      reason: reasonOf(cause),
    }),
  )

/** The entry `lstat` read, as a reading. */
const foundAt = (entry: Stats): CodexEntryFound =>
  new CodexEntryFound({
    link: entry.isSymbolicLink(),
    directory: entry.isDirectory(),
    regular: entry.isFile(),
    mode: entry.mode & modeBits,
    links: entry.nlink,
    ownerUid: entry.uid,
    userUid: userInfo().uid,
  })

/** Whether a thrown value is `lstat`'s report that nothing is at the path. */
const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === missingCode

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
