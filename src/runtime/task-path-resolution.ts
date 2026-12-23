// The resolution of a task path, link by link, opening nothing: the walk
// of its components in file system order with the links followed. It stands
// apart from file-presence.ts, which reads the file the resolved path names.
import {
  Array as Arr,
  Boolean,
  Combiner,
  Iterable,
  Match,
  Option,
  String as Str,
} from "effect"
import { resolve } from "node:path"
import { diskResolution } from "./launch-path-disk.ts"
import type { PathResolution } from "./launch-path-resolution.ts"

/**
 * The most links one resolution follows, as macOS's MAXSYMLINKS; the one
 * `realPathOfFileOrDirectory` follows too.
 */
const maximumLinks = 32

/** The root directory, and the separator of path components. */
const rootDirectory = "/"

/** The component naming a directory itself. */
const currentComponent = "."

/** The component naming a directory's parent. */
const parentComponent = ".."

/**
 * The absolute `path` with every link resolved, opening nothing (owner
 * ruling 7; correction 1, finding F4; correction 2, finding F1). The
 * components are walked in file system order, as realpath(3) walks them:
 * each is looked at with lstat(2) under the link-free directories before
 * it, a directory is entered, a link's text is walked in its place (from
 * the root when absolute), and `..` leaves the last directory entered, so
 * a `..` never removes a component before the file system has shown it
 * to be a directory. A link's text is walked the same way, so a dangling
 * link whose text is `jump/../task.md` reaches the parent of the
 * directory `jump` names, not the link's own directory. The last
 * component may be anything or nothing: a missing file, a FIFO or the
 * target of a dangling link is kept at the path the walk reached, so a
 * task reviewed through a link still names the file it reached after
 * that file is deleted. Once a component is missing, the rest are
 * appended as written, which keeps the history of a file whose directory
 * was deleted. A path the file system cannot resolve is returned as
 * given: one through a regular file or a FIFO, a `..` after a missing
 * component, more than 32 links (macOS's MAXSYMLINKS) or a link whose
 * text cannot be read. It names no file, and no recorded path, which is
 * always resolved, spells it. A relative `path` is returned as given.
 * Never fails.
 */
export const resolvedTaskPath = (path: string): string =>
  resolvedTaskPathWith(diskResolution)(path)

/** Resolves a task path using the supplied lstat and readlink operations. */
export const resolvedTaskPathWith =
  (resolution: PathResolution) =>
  (path: string): string =>
    Str.startsWith(rootDirectory)(path)
      ? Option.getOrElse(
          Option.map(
            walked(
              resolution,
              Arr.empty(),
              Str.split(path, rootDirectory),
              maximumLinks,
            ),
            asPath,
          ),
          () => path,
        )
      : path

/**
 * `path` absolute: as given when it is, otherwise after the working directory,
 * with nothing normalized.
 */
export const absoluteAsWritten = (path: string): string =>
  Str.startsWith(rootDirectory)(path)
    ? path
    : `${resolve(currentComponent)}${rootDirectory}${path}`

/** The link-free prefix, pending component cursor and remaining link budget. */
interface Walk {
  readonly resolved: ReadonlyArray<string>
  readonly pending: ReadonlyArray<string>
  readonly index: number
  readonly linksLeft: number
}

/**
 * The walk of {@link resolvedTaskPath}: iterates through pending components,
 * stopping when exhausted or when the file system cannot resolve the path.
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

/** Advances one component without copying the pending array. */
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
    Match.when(Match.is(Str.empty, currentComponent), () => Option.some(walk)),
    Match.when(parentComponent, () =>
      Option.some({ ...walk, resolved: Arr.dropRight(walk.resolved, 1) }),
    ),
    Match.orElse(() => steppedInto(resolution, walk, component)),
  )

/**
 * One named component looked at with lstat: a directory entered, a link
 * walked in its place, anything else kept only when it is last, and a
 * missing entry kept with the rest as written.
 */
const steppedInto = (
  resolution: PathResolution,
  walk: Walk,
  component: string,
): Option.Option<Walk> => {
  const entry = [...walk.resolved, component]
  return Option.match(resolution.kindOf(asPath(entry)), {
    onNone: () => missingTail(walk, entry),
    onSome: (kind) =>
      Boolean.match(kind.link, {
        onTrue: () => followedLink(resolution, walk, asPath(entry)),
        onFalse: () =>
          Option.liftPredicate(
            { ...walk, resolved: entry },
            () => kind.directory || walk.index === Arr.length(walk.pending),
          ),
      }),
  })
}

/**
 * The path past a missing entry: the rest's named components appended
 * as written; none when one is `..`, which the file system cannot take
 * from a directory that is not there.
 */
const missingTail = (
  walk: Walk,
  entry: ReadonlyArray<string>,
): Option.Option<Walk> => {
  const named = Arr.filter(
    Arr.drop(walk.pending, walk.index),
    (component) => Str.isNonEmpty(component) && component !== currentComponent,
  )
  return Option.liftPredicate(
    {
      ...walk,
      resolved: [...entry, ...named],
      index: Arr.length(walk.pending),
    },
    () => !Arr.contains(named, parentComponent),
  )
}

/**
 * The walk with the text of the link at `path` in its place; none past the last
 * link allowed or when the text cannot be read.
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
        resolved: Str.startsWith(rootDirectory)(text)
          ? Arr.empty()
          : walk.resolved,
        pending: [
          ...Str.split(text, rootDirectory),
          ...Arr.drop(walk.pending, walk.index),
        ],
        index: 0,
        linksLeft: walk.linksLeft - 1,
      })),
  )

/** The absolute path of link-free directories and a last component. */
const asPath = (components: ReadonlyArray<string>): string =>
  `${rootDirectory}${Arr.join(components, rootDirectory)}`
