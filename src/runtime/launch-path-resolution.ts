// The real path of a file or directory resolved one component at a time
// with lstat and readlink, opening nothing (review finding F4; correction
// 2, finding F2): the injected file system calls, the walk that follows
// links, and the production resolution on the disk. It stands apart from
// the launch's other file work in test-launch-files.ts.
import {
  Array as Arr,
  Boolean,
  Combiner,
  Effect,
  Iterable,
  Match,
  Option,
  String,
} from "effect"
import { lstatSync, readlinkSync } from "node:fs"
import { strictUtf8 } from "./strict-utf8.ts"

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

/** The link-free prefix and the cursor into the pending components. */
interface Walk {
  readonly resolved: ReadonlyArray<string>
  readonly pending: ReadonlyArray<string>
  readonly index: number
  readonly linksLeft: number
}

/**
 * The walk of {@link resolvedPathWith}, with a cursor into the pending
 * components and the remaining link budget. Stops on refusal or exhaustion.
 */
const walked = (
  resolution: PathResolution,
  resolved: ReadonlyArray<string>,
  pending: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> => {
  const initial = Option.some<Walk>({ resolved, pending, index: 0, linksLeft })
  return Option.map(
    Iterable.reduce(
      Iterable.unfold(initial, walkStep(resolution)),
      initial,
      Combiner.last<Option.Option<Walk>>().combine,
    ),
    (walk) => walk.resolved,
  )
}

/** Advances one component, retaining the pending array until a link. */
const walkStep =
  (resolution: PathResolution) => (current: Option.Option<Walk>) =>
    Option.flatMap(current, (walk) =>
      Option.map(Arr.get(walk.pending, walk.index), (component) => {
        const next = stepped(
          resolution,
          { ...walk, index: walk.index + 1 },
          component,
        )
        return [next, next] as const
      }),
    )

/** Walks a dot, parent, or named component. */
const stepped = (
  resolution: PathResolution,
  walk: Walk,
  component: string,
): Option.Option<Walk> =>
  Match.value(component).pipe(
    Match.when(Match.is(String.empty, currentComponent), () =>
      Option.some(walk),
    ),
    Match.when(parentComponent, () =>
      Option.some({ ...walk, resolved: Arr.dropRight(walk.resolved, 1) }),
    ),
    Match.orElse(() => steppedInto(resolution, walk, component)),
  )

/**
 * One named component looked at with lstat: a directory entered, a link walked
 * in its place, a last regular file kept.
 */
const steppedInto = (
  resolution: PathResolution,
  walk: Walk,
  component: string,
): Option.Option<Walk> => {
  const entry = [...walk.resolved, component]
  return Option.flatMap(resolution.kindOf(asPath(entry)), (kind) =>
    Boolean.match(kind.link, {
      onTrue: () => followedLink(resolution, walk, asPath(entry)),
      onFalse: () =>
        Option.liftPredicate(
          { ...walk, resolved: entry },
          () =>
            kind.directory ||
            (kind.file && walk.index === Arr.length(walk.pending)),
        ),
    }),
  )
}

/**
 * The walk with the text of the link at `path` in its place; none past the last
 * link allowed.
 */
const followedLink = (
  resolution: PathResolution,
  walk: Walk,
  path: string,
): Option.Option<Walk> =>
  Option.flatMap(
    Option.liftPredicate(walk.linksLeft, (left) => left > 0),
    () =>
      Option.map(resolution.linkText(path), (text) => ({
        resolved: text.startsWith(rootDirectory) ? [] : walk.resolved,
        pending: [
          ...text.split(rootDirectory),
          ...walk.pending.slice(walk.index),
        ],
        index: 0,
        linksLeft: walk.linksLeft - 1,
      })),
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
