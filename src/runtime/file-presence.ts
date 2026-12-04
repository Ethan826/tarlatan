// Whether a regular file is at a path, read without opening, following or
// creating anything (dogfood-14 owner ruling 1; review 2 F3). `next` names
// the newest handoff and the findings draft only when each file exists;
// lstat(2) reads the entry itself, so a link, a directory or a FIFO at the
// path is not a file there, and a path that cannot be read is not one
// either. `entryPresent` answers a different question (whether anything
// may be there, true when in doubt) and stays as it is.
//
// A task review and `task status` read their task and include paths
// through `inspectPath` (dogfood-17 owner rulings 3 and 7; correction 1,
// findings F2 and F4, and the coordinator's ruling R1): the path is
// resolved component by component in file system order, opening nothing
// (correction 2, finding F1), then opened once with
// O_RDONLY | O_NONBLOCK | O_NOFOLLOW, checked with fstat(2) and read
// through that one descriptor, so a FIFO swapped in at any moment can
// neither block the read nor be read. A task review passes the task's path
// a byte cap, which `task status` and include paths do not: a larger file
// fails with `FileTooLarge` on the size fstat reports, before any byte is
// read (dogfood-18a, the owner's ruling R6).
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { lstatSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { FileTooLarge, PathUnreadable } from "../domain/worktree.ts"
import {
  type ReadDescriptor,
  readRegularFileThrough,
  readRegularFileWithin,
} from "./regular-file-read.ts"
import { diskResolution } from "./test-launch-files.ts"

/**
 * A path as a task review records it: absolute, every link resolved, and
 * the bytes of the regular file there, read through one descriptor; none
 * when no regular file is there.
 */
export interface InspectedPath {
  readonly path: string
  readonly bytes: Option.Option<Uint8Array>
}

/**
 * Inspects `path` for a task review or `task status` (dogfood-17 owner
 * rulings 3 and 7): made absolute and resolved without opening anything,
 * then read only when a descriptor opened on it is a regular file, so a
 * FIFO, a directory or a missing file is reported and never read. Fails
 * with `PathUnreadable` when the resolved path cannot be opened for any
 * reason but that no regular file is there. Given `maxBytes`, fails with
 * `FileTooLarge` when the regular file there holds more, judged on the
 * size fstat reports before any byte is read (the owner's ruling R6);
 * without it, a file of any size is read.
 */
export type InspectPath = (
  path: string,
  maxBytes?: number,
) => Effect.Effect<InspectedPath, PathUnreadable | FileTooLarge>

/** The most links one resolution follows, as macOS's MAXSYMLINKS; the one `realPathOfFileOrDirectory` follows too. */
const maximumLinks = 32

/** The root directory, and the separator of path components. */
const rootDirectory = "/"

/** The component naming a directory itself. */
const currentComponent = "."

/** The component naming a directory's parent. */
const parentComponent = ".."

/**
 * True only when lstat(2) finds a regular file at `path`; false when
 * nothing is there, when the entry is a link, a directory or anything
 * else, and when lstat fails, such as for a path through a regular file.
 * Never fails.
 */
export const regularFilePresent = (path: string): Effect.Effect<boolean> =>
  Effect.sync(() =>
    Option.exists(
      Option.flatMap(
        Option.liftThrowable(() =>
          lstatSync(path, { throwIfNoEntry: false }),
        )(),
        Option.fromNullishOr,
      ),
      (entry) => entry.isFile(),
    ),
  )

/**
 * The production {@link InspectPath} (coordinator's ruling R1 on
 * correction 1). The path, made absolute against the working directory
 * without normalizing it, is resolved by {@link resolvedTaskPath}, which
 * calls only lstat(2) and readlink(2): Bun's `realpathSync` opens its
 * path, and opening a FIFO blocks (Runtime README, test-launch-files.ts).
 * The resolved path is then opened with O_RDONLY | O_NONBLOCK |
 * O_NOFOLLOW, which neither blocks on a FIFO nor follows a link swapped
 * in, the descriptor is checked with fstat(2), and only a regular file is
 * read, through that descriptor.
 */
export const inspectPath: InspectPath = (path, maxBytes) =>
  inspectPathWith(readFileSync)(path, maxBytes)

/**
 * {@link inspectPath} with every read through `readDescriptor`, so a
 * test can see that a file over `maxBytes` is never read (the owner's
 * ruling R6) and see any uncapped read; a read without a cap is
 * `readRegularFile`'s, as before.
 */
export const inspectPathWith =
  (readDescriptor: ReadDescriptor): InspectPath =>
  (path, maxBytes) =>
    Effect.suspend(() => {
      const resolved = resolvedTaskPath(absoluteAsWritten(path))
      const read =
        maxBytes === undefined
          ? readRegularFileThrough(readDescriptor)(resolved)
          : readRegularFileWithin(readDescriptor)(resolved, maxBytes)
      return Effect.map(read, (bytes) => ({ path: resolved, bytes }))
    })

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

/** `path` absolute: as given when it is, otherwise after the working directory, with nothing normalized. */
const absoluteAsWritten = (path: string): string =>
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

/** The walk with the text of the link at `path` in its place; none past the last link allowed or when the text cannot be read. */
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
