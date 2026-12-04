// The paths of a `tl-test` run (design, "The runner, `tl-test`", steps 1
// and 3; C1, D3; dogfood-10 rulings 4 and 10): real paths, the launch
// file's text, and the check that a file the agent named is a regular
// file reached through no link and lying inside the worktree. A FIFO is
// never opened or resolved: the file check runs lstat on every prefix
// first and realpath only on a regular file (Bun's realpath blocks on a
// FIFO), and the launch file is opened without blocking and read only
// when it is a regular file. The output file is in test-output.ts.
import { Array as Arr, Effect, Option, Predicate, String as Str } from "effect"
import {
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from "node:fs"
import { TextDecoder } from "node:util"
import {
  TestDidNotStart,
  TestRefusalReasons,
  TestRefused,
} from "../domain/test-runs.ts"
import { closeDescriptor } from "./test-output.ts"

/** What lstat says of one path, without following a link there. */
export interface PathEntry {
  readonly link: boolean
  readonly directory: boolean
  readonly file: boolean
}

/**
 * The two filesystem reads the file check makes (C1): lstat, none when
 * nothing is there, and realpath, none when it cannot be resolved. Tests
 * pass a recording probe to see the order of the calls.
 */
export interface PathProbe {
  /** What lstat finds at `path`, without following a link there; none when nothing is there. */
  readonly entryAt: (path: string) => Option.Option<PathEntry>
  /** The real path of `path`; none when it cannot be resolved. */
  readonly realPath: (path: string) => Option.Option<string>
}

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** The separator of path components. */
const separator = "/"

/** The launch file's decoder: strict, so bytes that are not UTF-8 make it unreadable. */
const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** The file system as the file check reads it: `lstatSync` and `realpathSync`, neither throwing. */
export const diskProbe: PathProbe = {
  entryAt: (path) =>
    Option.map(
      Option.flatMap(
        Option.liftThrowable(() =>
          lstatSync(path, { throwIfNoEntry: false }),
        )(),
        Option.fromNullishOr,
      ),
      (stats) => ({
        link: stats.isSymbolicLink(),
        directory: stats.isDirectory(),
        file: stats.isFile(),
      }),
    ),
  realPath: (path) => Option.liftThrowable(() => realpathSync(path))(),
}

/**
 * The real path of `path`, every link resolved; fails with
 * {@link TestDidNotStart} naming `role` when it cannot be resolved.
 * Program computes the worktree's once, so a worktree under a linked
 * parent is accepted (C1, ruling 4).
 */
export const realPathOf = (
  path: string,
  role: string,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.try({
    try: () => realpathSync(path),
    catch: (cause) =>
      new TestDidNotStart({
        reason: `${role} has no real path (${reasonOf(cause)})`,
      }),
  })

/**
 * The launch file's text, read as UTF-8 through a descriptor opened
 * without blocking and without following a link: a FIFO or anything else
 * that is not a regular file is refused before any read, so it cannot
 * hold `tl-test` (D3, review finding F5). Fails with
 * {@link TestDidNotStart}.
 */
export const readLaunchText = (
  path: string,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.acquireUseRelease(
    Effect.try({
      try: () =>
        openSync(
          path,
          constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
        ),
      catch: launchUnreadable,
    }),
    launchTextAt,
    closeDescriptor,
  )

/**
 * Passes when `relativePath`, a plain path the text checks accepted,
 * names a regular file in the worktree (C1, dogfood-10 ruling 4), as
 * `probe` reads the file system: lstat of every prefix under
 * `worktreeRealPath`, in order, finds no symbolic link (`link-on-path`),
 * every prefix but the last is a directory and the last is a regular
 * file (`not-regular-file`, also for nothing there). Only then is the
 * file's real path taken, which must lie strictly inside
 * `worktreeRealPath` (`outside-worktree`), so realpath never reaches a
 * FIFO. `worktreeRealPath` must already be a real path; `/` is one (F9).
 */
export const inspectTestFileWith =
  (probe: PathProbe) =>
  (
    worktreeRealPath: string,
    relativePath: string,
  ): Effect.Effect<void, TestRefused> => {
    const components = Str.split(relativePath, separator)
    const lastIndex = Arr.length(components) - 1
    const prefixAt = (index: number) =>
      pathUnder(
        worktreeRealPath,
        Arr.join(Arr.take(components, index + 1), separator),
      )
    const checkPrefix = (_component: string, index: number) =>
      prefixCheck(probe, prefixAt(index), relativePath, index === lastIndex)
    return Effect.andThen(
      Effect.forEach(components, checkPrefix, { discard: true }),
      Effect.suspend(() => containment(probe, worktreeRealPath, relativePath)),
    )
  }

/** {@link inspectTestFileWith} on the disk: what `tl-test` runs. */
export const inspectTestFile: (
  worktreeRealPath: string,
  relativePath: string,
) => Effect.Effect<void, TestRefused> = inspectTestFileWith(diskProbe)

/** The launch file's text through `descriptor`, when fstat finds a regular file. */
const launchTextAt = (
  descriptor: number,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.flatMap(
    Effect.try({
      try: () => fstatSync(descriptor).isFile(),
      catch: launchUnreadable,
    }),
    (isFile) =>
      isFile
        ? Effect.try({
            try: () => strictDecoder.decode(readFileSync(descriptor)),
            catch: launchUnreadable,
          })
        : Effect.fail(
            new TestDidNotStart({
              reason: "the launch file is not a regular file",
            }),
          ),
  )

/** The launch file could not be opened or read. */
const launchUnreadable = (cause: unknown) =>
  new TestDidNotStart({
    reason: `the launch file cannot be read (${reasonOf(cause)})`,
  })

/**
 * Checks one prefix of the path at `path`: nothing there, or anything but
 * a directory before the last component, is `not-regular-file`; a link is
 * `link-on-path`; the last component must be a regular file.
 */
const prefixCheck = (
  probe: PathProbe,
  path: string,
  relativePath: string,
  isLast: boolean,
): Effect.Effect<void, TestRefused> =>
  Option.match(probe.entryAt(path), {
    onNone: () =>
      Effect.fail(refusal(TestRefusalReasons.NotRegularFile, relativePath)),
    onSome: (entry) =>
      entry.link
        ? Effect.fail(refusal(TestRefusalReasons.LinkOnPath, relativePath))
        : (isLast ? entry.file : entry.directory)
          ? Effect.void
          : Effect.fail(
              refusal(TestRefusalReasons.NotRegularFile, relativePath),
            ),
  })

/** Passes when the regular file's real path lies strictly inside the worktree's real path. */
const containment = (
  probe: PathProbe,
  worktreeRealPath: string,
  relativePath: string,
): Effect.Effect<void, TestRefused> =>
  Option.match(probe.realPath(pathUnder(worktreeRealPath, relativePath)), {
    onNone: () =>
      Effect.fail(refusal(TestRefusalReasons.NotRegularFile, relativePath)),
    onSome: (realPath) =>
      Str.startsWith(directoryPrefix(worktreeRealPath))(realPath)
        ? Effect.void
        : Effect.fail(
            refusal(TestRefusalReasons.OutsideWorktree, relativePath),
          ),
  })

/** `relativePath` under the directory `root`, with one separator between them, also when `root` is `/` (F9). */
const pathUnder = (root: string, relativePath: string): string =>
  `${directoryPrefix(root)}${relativePath}`

/** `root` ending in exactly one separator: `/` stays `/`, any other real path gains one (F9). */
const directoryPrefix = (root: string): string =>
  Str.endsWith(separator)(root) ? root : `${root}${separator}`

/** A refusal for `reason` concerning the file the agent named. */
const refusal = (reason: TestRefused["reason"], relativePath: string) =>
  new TestRefused({ reason, argument: relativePath })

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
