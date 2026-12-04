// The reviewer's Codex home on disk (dogfood-9 owner rulings 4 and 5): what is
// at `codex-home`, `home/`, `codex/` and the login `codex/auth.json`, each read
// with `lstat` so a link at the path is seen and not followed, and which
// forbidden entries are there. `lstat` follows a link above the path, so a path
// is inspected only when every directory above it inside the home is a real
// directory, not a link (finding F2); under anything else it reads as unchecked
// and its forbidden entries are not looked for. The mode keeps the set-user-id,
// set-group-id and sticky bits (finding F4), and the kind tells a regular file
// from a FIFO, socket or device (finding F3); the link count shows a file
// another path also names. Creation of a missing directory reuses git's home
// creation (mode 0700, set again so the umask cannot change it). A forbidden
// entry whose `lstat` fails with anything but ENOENT is reported as
// uninspected, with the failure, not as present (finding D9-REVIEW-8). The
// `lstat` is injected, so a test can make it fail as an unprivileged user's
// would whatever the privileges of the user running it (finding D9-REVIEW-13).
// Nothing here removes, empties, moves or changes an existing entry, and the
// login file is never opened.
import { Array as Arr, Effect, Option, Result } from "effect"
import {
  codexConfigForbidden,
  codexConfigHomeName,
  type CodexEntryReading,
  CodexEntryUninspected,
  CodexHomeReading,
  codexLoginName,
  codexUserForbidden,
  codexUserHomeName,
} from "../domain/codex-home.ts"
import {
  type Lstat,
  isInspectable,
  isMissing,
  localLstat,
  readEntry,
  readUnderWith,
  reasonOf,
} from "./codex-home-entry.ts"

export { type Lstat, type Stats, localLstat } from "./codex-home-entry.ts"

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
      const rootReading = yield* readEntry(lstat, root)
      const homePath = `${root}/${codexUserHomeName}`
      const codexPath = `${root}/${codexConfigHomeName}`
      const home = yield* readUnder(rootReading, homePath)
      const codex = yield* readUnder(rootReading, codexPath)
      const forbidden = yield* forbiddenEntries(
        lstat,
        { reading: codex, path: codexPath },
        { reading: home, path: homePath },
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

/**
 * What is at the Codex home `root`, read with the file system's own `lstat`;
 * see {@link readCodexHomeWith}.
 */
export const readCodexHome: (root: string) => Effect.Effect<CodexHomeReading> =
  readCodexHomeWith(localLstat)

/**
 * What `lstat` showed of one forbidden entry: its label when an entry is
 * there, or why its presence could not be ruled out.
 */
type ForbiddenFinding = Result.Result<string, CodexEntryUninspected>

/** A directory of the Codex home, as read, and its path. */
interface ScannedDirectory {
  readonly reading: CodexEntryReading
  readonly path: string
}

/**
 * The forbidden entries under `codex/` and then under `home/`, each looked
 * for only under a real directory: those found and those that could not be
 * inspected, `codex/`'s first. Never fails.
 */
const forbiddenEntries = (
  lstat: Lstat,
  codex: ScannedDirectory,
  home: ScannedDirectory,
) =>
  Effect.gen(function* () {
    const forbiddenUnder = forbiddenUnderWith(lstat)
    const inCodex = yield* forbiddenUnder(
      codex.reading,
      codex.path,
      codexConfigHomeName,
      codexConfigForbidden,
    )
    const inHome = yield* forbiddenUnder(
      home.reading,
      home.path,
      codexUserHomeName,
      codexUserForbidden,
    )
    return Arr.appendAll(inCodex, inHome)
  })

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
