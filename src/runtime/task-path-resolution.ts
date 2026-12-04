// The resolution of a task path, link by link, opening nothing: the walk
// of its components in file system order with the links followed. It stands
// apart from file-presence.ts, which reads the file the resolved path names.
import { Array as Arr, Option, String as Str } from "effect"
import { resolve } from "node:path"
import { diskResolution } from "./launch-path-resolution.ts"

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
  Str.startsWith(rootDirectory)(path)
    ? Option.getOrElse(
        Option.map(
          walked([], Str.split(path, rootDirectory), maximumLinks),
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

/**
 * The walk of {@link resolvedTaskPath}: `resolved`, the link-free
 * directories so far, then the `pending` components, with `linksLeft`
 * links still allowed; none when the file system cannot resolve the
 * path. A self tail call.
 */
const walked = (
  resolved: ReadonlyArray<string>,
  pending: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> => {
  const [component, ...rest] = pending
  return component === undefined
    ? Option.some(resolved)
    : component === "" || component === currentComponent
      ? walked(resolved, rest, linksLeft)
      : component === parentComponent
        ? walked(Arr.dropRight(resolved, 1), rest, linksLeft)
        : steppedInto(resolved, component, rest, linksLeft)
}

/**
 * One named component looked at with lstat: a directory entered, a link
 * walked in its place, anything else kept only when it is last, and a
 * missing entry kept with the rest as written.
 */
const steppedInto = (
  resolved: ReadonlyArray<string>,
  component: string,
  rest: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> => {
  const entry = [...resolved, component]
  return Option.match(diskResolution.kindOf(asPath(entry)), {
    onNone: () => missingTail(entry, rest),
    onSome: (kind) =>
      kind.link
        ? followedLink(resolved, asPath(entry), rest, linksLeft)
        : kind.directory
          ? walked(entry, rest, linksLeft)
          : Arr.isReadonlyArrayEmpty(rest)
            ? Option.some(entry)
            : Option.none(),
  })
}

/**
 * The path past a missing `entry`: the rest's named components appended
 * as written; none when one is `..`, which the file system cannot take
 * from a directory that is not there.
 */
const missingTail = (
  entry: ReadonlyArray<string>,
  rest: ReadonlyArray<string>,
): Option.Option<ReadonlyArray<string>> => {
  const named = Arr.filter(
    rest,
    (component) => component !== "" && component !== currentComponent,
  )
  return Arr.contains(named, parentComponent)
    ? Option.none()
    : Option.some([...entry, ...named])
}

/**
 * The walk with the text of the link at `path` in its place; none past the last
 * link allowed or when the text cannot be read.
 */
const followedLink = (
  resolved: ReadonlyArray<string>,
  path: string,
  rest: ReadonlyArray<string>,
  linksLeft: number,
): Option.Option<ReadonlyArray<string>> =>
  linksLeft === 0
    ? Option.none()
    : Option.flatMap(diskResolution.linkText(path), (text) =>
        walked(
          Str.startsWith(rootDirectory)(text) ? [] : resolved,
          [...Str.split(text, rootDirectory), ...rest],
          linksLeft - 1,
        ),
      )

/** The absolute path of link-free directories and a last component. */
const asPath = (components: ReadonlyArray<string>): string =>
  `${rootDirectory}${Arr.join(components, rootDirectory)}`
