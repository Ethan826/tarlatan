// The directories and paths a kept ref may live under: pure path text work
// on refs and git directories, apart from judging the listed refs.
import { Array as Arr, String } from "effect"
import { keptRefRoot } from "../domain/kept-snapshots.ts"

/** The separator between a ref's segments. */
export const segmentSeparator = "/"

/** A path segment that names its own directory. */
export const currentSegment = "."

/** A path segment that names the parent directory. */
export const parentSegment = ".."

/**
 * A path's segments with empty and `.` segments dropped and each `..` removing
 * the one before it.
 */
export const normalizedSegments = (path: string): ReadonlyArray<string> =>
  Arr.reduce(
    String.split(path, segmentSeparator),
    Arr.empty<string>(),
    (kept, segment) =>
      String.isEmpty(segment) || segment === currentSegment
        ? kept
        : segment === parentSegment
          ? Arr.dropRight(kept, 1)
          : Arr.append(kept, segment),
  )

/**
 * Whether `ref` lies under `prefix`, such as `refs/tarlatan/<sessionId>/`,
 * after both are normalized as paths (review F3A): the ref's segments
 * begin with the prefix's and hold at least one more. A finished close
 * deletes only such names, so no name that climbs out of the session's
 * prefix with `..` or reads under it only before normalization is deleted.
 */
export const liesUnder = (prefix: string, ref: string): boolean => {
  const base = normalizedSegments(prefix)
  const segments = normalizedSegments(ref)
  return (
    Arr.length(segments) > Arr.length(base) &&
    Arr.join(Arr.take(segments, Arr.length(base)), segmentSeparator) ===
      Arr.join(base, segmentSeparator)
  )
}

/**
 * The directories, relative to the common git directory, that a loose ref
 * `ref` under `refs/tarlatan/` lies in on the files backend, from
 * `refs/tarlatan` down to the ref's own directory (review F3A): for
 * `refs/tarlatan/s-1/op-1/end`, `refs/tarlatan`, `refs/tarlatan/s-1` and
 * `refs/tarlatan/s-1/op-1`. The ref's own file is not among them: a
 * symbolic link there is a symbolic ref, which `update-ref --no-deref`
 * deletes itself without following.
 */
export const looseDirectoriesOf = (ref: string): ReadonlyArray<string> => {
  const root = Arr.join(normalizedSegments(keptRefRoot), segmentSeparator)
  const segments = segmentsOf(ref)
  return Arr.makeBy(Arr.length(segments), (depth) =>
    Arr.join(Arr.prepend(Arr.take(segments, depth), root), segmentSeparator),
  )
}

/**
 * The directories, relative to the common git directory, that the close
 * checks for symbolic links before it deletes any of `refs` (review F3A,
 * F4A): the refs directory itself, the first segment of `refs/tarlatan/`,
 * then {@link looseDirectoriesOf} each ref, each directory once, in order.
 */
export const guardedDirectoriesOf = (
  refs: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Arr.dedupe(
    Arr.appendAll(
      Arr.take(normalizedSegments(keptRefRoot), refsDirectoryDepth),
      Arr.flatMap(refs, looseDirectoriesOf),
    ),
  )

/** The segments of the refs directory's own path: `refs`. */
export const refsDirectoryDepth = 1

/**
 * The directory, relative to the common git directory, that holds the files
 * backend's reflogs.
 */
export const logsDirectory = "logs"

/**
 * The directories, relative to the common git directory, that hold the
 * reflogs of `refs` on the files backend, which the close also checks for
 * symbolic links (review F5D, coordinator ruling R2): git unlinks a ref's
 * reflog before it deletes the ref, so a linked directory under `logs`
 * would take another branch's reflog. `logs` itself, then `logs/` before
 * each of {@link guardedDirectoriesOf}: for `refs/tarlatan/s-1/open`,
 * `logs`, `logs/refs`, `logs/refs/tarlatan` and `logs/refs/tarlatan/s-1`.
 */
export const reflogDirectoriesOf = (
  refs: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Arr.prepend(
    Arr.map(
      guardedDirectoriesOf(refs),
      (directory) => `${logsDirectory}${segmentSeparator}${directory}`,
    ),
    logsDirectory,
  )

/**
 * Whether `path` holds a `.` or `..` segment, which git would resolve against
 * the file system.
 */
export const hasDotSegment = (path: string): boolean =>
  Arr.some(
    String.split(path, segmentSeparator),
    (segment) => segment === currentSegment || segment === parentSegment,
  )

/** `path` without one trailing slash. */
export const withoutTrailingSlash = (path: string): string =>
  String.endsWith(segmentSeparator)(path)
    ? String.slice(0, -String.length(segmentSeparator))(path)
    : path

/**
 * Whether `path` names the recorded common directory `recorded` as written
 * (review F5A, coordinator ruling R2): neither holds a `.` or `..` segment,
 * and the two are the same string once one trailing slash is removed from
 * each. No symbolic link is resolved, so a path whose equivalence would
 * rest on resolving one is no match and the close deletes nothing.
 */
export const namesAsWritten = (recorded: string, path: string): boolean =>
  !hasDotSegment(recorded) &&
  !hasDotSegment(path) &&
  withoutTrailingSlash(path) === withoutTrailingSlash(recorded)

/**
 * The text `git worktree add` writes to every linked worktree's
 * `commondir` file (gitrepository-layout(5)): the common directory as two
 * levels up from the worktree's git directory `<common>/worktrees/<name>`.
 */
export const linkedCommonDirText = "../.."

/**
 * The directory under the common git directory that holds each linked
 * worktree's git directory.
 */
export const worktreesDirectory = "worktrees"

/**
 * Whether `gitDir` is, as written, a linked worktree's git directory
 * directly under `recorded`: `<recorded>/worktrees/<name>`, `<name>` one
 * segment, with no `.` or `..` segment anywhere. Only then does the
 * `commondir` text {@link linkedCommonDirText} lead from `gitDir` back to
 * `recorded`, and only when neither `worktrees` nor `<name>` is a symbolic
 * link, which the caller checks (review F5A).
 */
export const isLinkedGitDirOf = (recorded: string, gitDir: string): boolean => {
  const base =
    `${withoutTrailingSlash(recorded)}${segmentSeparator}` +
    `${worktreesDirectory}${segmentSeparator}`
  const path = withoutTrailingSlash(gitDir)
  const name = String.slice(String.length(base))(path)
  return (
    !hasDotSegment(recorded) &&
    !hasDotSegment(path) &&
    String.startsWith(base)(path) &&
    String.isNonEmpty(name) &&
    !String.includes(segmentSeparator)(name)
  )
}

/** A ref's segments after `refs/tarlatan/`. */
export const segmentsOf = (ref: string): ReadonlyArray<string> =>
  String.split(String.slice(String.length(keptRefRoot))(ref), segmentSeparator)
