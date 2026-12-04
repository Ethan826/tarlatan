// The real path of a file or directory resolved one component at a time
// with lstat and readlink, opening nothing (review finding F4; correction
// 2, finding F2): the injected file system calls, the walk that follows
// links, and the production resolution on the disk. It stands apart from
// the launch's other file work in test-launch-files.ts.
import { Array as Arr, Effect, Option } from "effect"
import { lstatSync, readlinkSync } from "node:fs"
import { strictUtf8 } from "./strict-utf8.ts"

/**
 * The most links one resolution follows, as macOS's MAXSYMLINKS; past it the
 * path has no real path (ELOOP).
 */
const maximumLinks = 32

/** The root directory, and the separator of path components. */
const rootDirectory = "/"

/** The component naming a directory itself. */
const currentComponent = "."

/** The component naming a directory's parent. */
const parentComponent = ".."

/**
 * What lstat(2) finds at a path, without following a link there; all false for
 * a FIFO, a socket or a device.
 */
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
  /**
   * What is at `path`, without following a link there; none when nothing is or
   * it cannot be read.
   */
  readonly kindOf: (path: string) => Option.Option<EntryKind>
  /**
   * The text of the link at `path`, never followed; none when it cannot be read
   * or is not UTF-8.
   */
  readonly linkText: (path: string) => Option.Option<string>
}

/**
 * The file system as {@link resolvedPathWith} reads it: lstat and readlink,
 * neither throwing.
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
 * it, and every refusing containment also compares {@link
 * runtime/launch-entry-identity!diskIdentity} (owner's ruling R2, correction 4,
 * finding F1). Never throws.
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

/**
 * {@link resolvedPathWith} on the disk: the real path of a regular file or a
 * directory, opening nothing.
 */
export const realPathOfFileOrDirectory: (
  path: string,
) => Option.Option<string> = resolvedPathWith(diskResolution)

/** {@link realPathOfFileOrDirectory} as an effect. Never fails. */
export const realPathIfAny = (
  path: string,
): Effect.Effect<Option.Option<string>> =>
  Effect.sync(() => realPathOfFileOrDirectory(path))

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

/**
 * One named component looked at with lstat: a directory entered, a link walked
 * in its place, a last regular file kept.
 */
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

/**
 * The walk with the text of the link at `path` in its place; none past the last
 * link allowed.
 */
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
