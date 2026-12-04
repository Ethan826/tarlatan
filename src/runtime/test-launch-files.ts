// The file system work of a launch with test commands (design
// 2026-11-30-agent-run-tests-design.md, "The profile", "Preflight",
// "Removing the temporary directory"; dogfood-11 rulings 3, 4, 7 and 8):
// whether a program is an executable regular file, without starting it;
// real paths; the launcher, written with exclusive creation over a
// removed predecessor; the temporary directory, mode 0700, with the device
// and inode it was made with; an entry's identity read without following a
// link; whether a directory is the user's own; a rename; and where the
// running tarlatan's own files are. Features decides on what these read.
import { Array as Arr, Effect, Option, Predicate } from "effect"
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  fchmodSync,
  fsyncSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs"
import { userInfo } from "node:os"
import { resolve } from "node:path"
import { TextEncoder } from "node:util"
import type { IdentityLookup } from "../domain/path-containment.ts"
import { TestLaunchFilesFailed } from "../domain/test-commands.ts"
import { strictUtf8 } from "./strict-utf8.ts"

/**
 * What lstat says identifies an entry, read without following a link
 * (ruling 8), its device and inode as exact 64-bit values (correction 5,
 * finding F1).
 */
export interface EntryIdentity {
  readonly device: bigint
  readonly inode: bigint
  readonly directory: boolean
  readonly link: boolean
}

/** A launch's temporary directory as made: its path and the exact device and inode it was made with (ruling 8; finding F1). */
export interface MadeDirectory {
  readonly path: string
  readonly device: bigint
  readonly inode: bigint
}

/** lstat's options for an exact device and inode: 64-bit integers, never numbers (correction 5, finding F1). */
const exactIdentity: { readonly bigint: true } = { bigint: true }

/** The launcher's mode: read and execute for its owner only (ruling 4). */
const launcherMode = 0o500

/** The temporary directory's mode: its owner only (ruling 3). */
const privateDirectoryMode = 0o700

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The running tarlatan's root, as this module's location gives it:
 * two directories above `src/runtime` (ruling 4). Program takes its real
 * path; it holds `src/facade/tl-test.ts` and `node_modules`.
 */
export const runningTarlatanRoot = `${import.meta.dirname}/../..`

/**
 * The running tarlatan's working directory, as an absolute path
 * (`path.resolve(".")`), from which a relative or empty `PATH` entry is
 * resolved when Node is looked for (ruling 4; correction 3, finding F3).
 * Program reads it once, at construction.
 */
export const workingDirectory: Effect.Effect<string> = Effect.sync(() =>
  resolve("."),
)

/**
 * Whether `path` names an executable regular file, following links:
 * stat(2), which never opens the entry, finds a regular file, and only
 * then access(2) grants execute permission. A FIFO, direct or behind a
 * link, is refused before anything could open it, so preflight cannot
 * block while the project lock is held (review finding F4). Starts no
 * process; never fails (design "Preflight").
 */
export const isExecutableFile = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.getOrElse(
      Option.liftThrowable(
        () => statSync(path).isFile() && grantsExecute(path),
      )(),
      () => false,
    ),
  )

/** What lstat(2) finds at a path, without following a link there; all false for a FIFO, a socket or a device. */
export interface EntryKind {
  readonly link: boolean
  readonly directory: boolean
  readonly file: boolean
}

/**
 * The two file system calls {@link resolvedPathWith} makes, neither of
 * which opens the entry it names: lstat(2) and readlink(2). Bun's
 * `realpathSync` normalizes its path and then opens it, so it would block
 * on a FIFO swapped in after any earlier look; it is not called here
 * (correction 2, finding F2). Tests substitute one to change an entry
 * between calls.
 */
export interface PathResolution {
  /** What is at `path`, without following a link there; none when nothing is or it cannot be read. */
  readonly kindOf: (path: string) => Option.Option<EntryKind>
  /** The text of the link at `path`, never followed; none when it cannot be read or is not UTF-8. */
  readonly linkText: (path: string) => Option.Option<string>
}

/** The most links one resolution follows, as macOS's MAXSYMLINKS; past it the path has no real path (ELOOP). */
const maximumLinks = 32

/** The root directory, and the separator of path components. */
const rootDirectory = "/"

/** The component naming a directory itself. */
const currentComponent = "."

/** The component naming a directory's parent. */
const parentComponent = ".."

/** The file system as {@link resolvedPathWith} reads it: lstat and readlink, neither throwing. */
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

/**
 * The real path of the absolute `path` when it names a regular file or a
 * directory, resolved one component at a time through `resolution`, the
 * walk POSIX realpath(3) describes, without opening anything (review
 * finding F4; correction 2, finding F2). Each component is looked at with
 * lstat on the link-free prefix before it: a directory is entered, a link
 * is read with readlink and its text walked in its place (from the root
 * when absolute), at most 32 links in all (macOS's MAXSYMLINKS), and `..`
 * leaves the link-free prefix's last directory. A regular file must be the
 * last component. A FIFO, a socket or a device anywhere, a missing entry,
 * a relative `path` or a link loop gives none. An entry replaced after it
 * was looked at is never opened: what the walk returns is the path as
 * looked at, and a replacement of a directory it has yet to walk through
 * gives none. Names keep the case they were written in, and a firmlink
 * such as macOS's `/System/Volumes/Data` is a directory, so its spelling
 * is kept too: a real path names an entry but is not the only spelling of
 * it, and every refusing containment also compares {@link diskIdentity}
 * (owner's ruling R2, correction 4, finding F1). Never throws.
 */
export const resolvedPathWith =
  (resolution: PathResolution) =>
  (path: string): Option.Option<string> =>
    path.startsWith(rootDirectory)
      ? Option.map(
          walked(resolution, [], path.split(rootDirectory), maximumLinks),
          asPath,
        )
      : Option.none()

/** {@link resolvedPathWith} on the disk: the real path of a regular file or a directory, opening nothing. */
export const realPathOfFileOrDirectory: (
  path: string,
) => Option.Option<string> = resolvedPathWith(diskResolution)

/** {@link realPathOfFileOrDirectory} as an effect. Never fails. */
export const realPathIfAny = (
  path: string,
): Effect.Effect<Option.Option<string>> =>
  Effect.sync(() => realPathOfFileOrDirectory(path))

/**
 * Writes the launcher at `path` (ruling 4): whatever file was there is
 * removed, then a new one is created exclusively, without following a
 * link, at mode 0500, so no descriptor open on a predecessor sees the new
 * text; the mode is set again on the descriptor, the text written and
 * flushed. Fails with {@link TestLaunchFilesFailed}.
 */
export const writeLauncher = (
  path: string,
  text: string,
): Effect.Effect<void, TestLaunchFilesFailed> =>
  Effect.acquireUseRelease(
    attempt(path, () => {
      rmSync(path, { recursive: false, force: true })
      return openSync(path, exclusiveCreate(), launcherMode)
    }),
    (descriptor) =>
      attempt(path, () => {
        fchmodSync(descriptor, launcherMode)
        writeAll(descriptor, new TextEncoder().encode(text), 0)
        fsyncSync(descriptor)
      }),
    (descriptor) =>
      Effect.ignore(
        attempt(path, () => {
          closeSync(descriptor)
        }),
        { log: true },
      ),
  )

/**
 * Makes a fresh directory named `<prefix><unique>` in `root` with mode
 * 0700, set again so the umask cannot change it, and reads its device and
 * inode for the check before removal (rulings 3 and 8). `root` must be a
 * real path, so the result is one. Fails with {@link TestLaunchFilesFailed}.
 */
export const makeTemporaryDirectory = (
  root: string,
  prefix: string,
): Effect.Effect<MadeDirectory, TestLaunchFilesFailed> =>
  attempt(`${root}/${prefix}`, () => {
    const path = mkdtempSync(`${root}/${prefix}`)
    chmodSync(path, privateDirectoryMode)
    const made = lstatSync(path, exactIdentity)
    return { path, device: made.dev, inode: made.ino }
  })

/**
 * The device and inode of the entry at `path`, read with lstat(2), which
 * neither follows a link at the path nor opens anything, so a FIFO cannot
 * block it; none when nothing is there or it cannot be read. The lookup
 * every refusing containment of a launch also decides by (owner's ruling
 * R2, correction 4, finding F1): two spellings of one directory, such as
 * `/System/Volumes/Data/Users/o` and `/Users/o` on macOS, have one
 * identity though the real-path walk keeps both as written. Never throws.
 */
export const diskIdentity: IdentityLookup = (path) =>
  Option.map(
    Option.liftThrowable(() => lstatSync(path, exactIdentity))(),
    (entry) => ({ device: entry.dev, inode: entry.ino }),
  )

/** The numeric id of the user tarlatan runs as, which names the client's own writable area (owner's ruling R2). */
export const userId: Effect.Effect<number> = Effect.sync(() => userInfo().uid)

/** The identity of the entry at `path`, read without following a link; none when nothing is there or it cannot be read. */
export const entryIdentity = (
  path: string,
): Effect.Effect<Option.Option<EntryIdentity>> =>
  Effect.sync(() =>
    Option.liftThrowable(() => {
      const entry = lstatSync(path, exactIdentity)
      return {
        device: entry.dev,
        inode: entry.ino,
        directory: entry.isDirectory(),
        link: entry.isSymbolicLink(),
      }
    })(),
  )

/**
 * Whether anything, a link or a FIFO included, is at `path`, read with
 * lstat(2), which neither opens nor reads the entry, so a record that
 * cannot be read, or a FIFO, neither fails nor blocks (dogfood-11 ruling
 * 10; correction 2, finding F4). False only when lstat finds nothing
 * there; true when lstat itself fails, so a doubt keeps the review
 * brief's caution. Never fails.
 */
export const entryPresent = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.match(
      Option.liftThrowable(() => lstatSync(path, { throwIfNoEntry: false }))(),
      {
        onNone: () => true,
        onSome: Predicate.isNotUndefined,
      },
    ),
  )

/** Whether the entry at `path`, read without following a link, belongs to the user tarlatan runs as; false when it cannot be read. */
export const ownedByUser = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.getOrElse(
      Option.liftThrowable(() => lstatSync(path).uid === userInfo().uid)(),
      () => false,
    ),
  )

/** Renames `from` to `to` in one step (rename(2)). Fails with {@link TestLaunchFilesFailed} naming `from`. */
export const renameEntry = (
  from: string,
  to: string,
): Effect.Effect<void, TestLaunchFilesFailed> =>
  attempt(from, () => {
    renameSync(from, to)
  })

/** True when access(2) grants the process execute permission on `path`; throws otherwise. */
const grantsExecute = (path: string): boolean => {
  accessSync(path, constants.X_OK)
  return true
}

/**
 * The walk of {@link resolvedPathWith}: `resolved`, the link-free
 * directories so far, then the `pending` components, with `linksLeft`
 * links still allowed; a self tail call.
 */
const walked = (
  resolution: PathResolution,
  resolved: ReadonlyArray<string>,
  pending: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> => {
  const [component, ...rest] = pending
  return component === undefined
    ? Option.some(resolved)
    : component === "" || component === currentComponent
      ? walked(resolution, resolved, rest, linksLeft)
      : component === parentComponent
        ? walked(resolution, Arr.dropRight(resolved, 1), rest, linksLeft)
        : steppedInto(resolution, resolved, component, rest, linksLeft)
}

/** One named component looked at with lstat: a directory entered, a link walked in its place, a last regular file kept. */
const steppedInto = (
  resolution: PathResolution,
  resolved: ReadonlyArray<string>,
  component: string,
  rest: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> => {
  const entry = [...resolved, component]
  return Option.flatMap(resolution.kindOf(asPath(entry)), (kind) =>
    kind.link
      ? followedLink(resolution, resolved, asPath(entry), rest, linksLeft)
      : kind.directory || (kind.file && Arr.isReadonlyArrayEmpty(rest))
        ? walked(resolution, entry, rest, linksLeft)
        : Option.none(),
  )
}

/** The walk with the text of the link at `path` in its place; none past the last link allowed. */
const followedLink = (
  resolution: PathResolution,
  resolved: ReadonlyArray<string>,
  path: string,
  rest: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> =>
  linksLeft === 0
    ? Option.none()
    : Option.flatMap(resolution.linkText(path), (text) =>
        walked(
          resolution,
          text.startsWith(rootDirectory) ? [] : resolved,
          [...text.split(rootDirectory), ...rest],
          linksLeft - 1,
        ),
      )

/** The absolute path of link-free directories. */
const asPath = (components: ReadonlyArray<string>): string =>
  `${rootDirectory}${components.join(rootDirectory)}`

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

/** The open(2) flags of the launcher: write only, created by this open, failing when anything, a link included, is there. */
const exclusiveCreate = (): number =>
  constants.O_WRONLY |
  constants.O_CREAT |
  constants.O_EXCL |
  constants.O_NOFOLLOW

/** Writes `bytes` from `offset` to the end, repeating while `writeSync` writes fewer; a self tail call. */
const writeAll = (
  descriptor: number,
  bytes: Uint8Array,
  offset: number,
): number =>
  offset >= bytes.byteLength
    ? offset
    : writeAll(
        descriptor,
        bytes,
        offset +
          writeSync(descriptor, bytes, offset, bytes.byteLength - offset),
      )

/** Runs a file call, turning what it throws into {@link TestLaunchFilesFailed} for `path`. */
const attempt = <A>(
  path: string,
  call: () => A,
): Effect.Effect<A, TestLaunchFilesFailed> =>
  Effect.try({
    try: call,
    catch: (cause) =>
      new TestLaunchFilesFailed({ path, reason: reasonOf(cause) }),
  })

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
