// Containment of one path in another for the checks that refuse a launch
// with test commands (design 2026-11-30-agent-run-tests-design.md, "The
// profile", "Configuration"; dogfood-11 rulings 2 to 5, owner's ruling R1
// of correction 2). macOS volumes are case-insensitive by default, so a
// path written in another case names the same entry; every containment
// check that refuses compares paths with letter case folded, and fails
// closed: on a case-sensitive volume it may refuse a path that was safe.
// The plain absolute path is the stricter rule the test profile's
// additions bind (no `.` or `..` component), shared here so Features and
// Format apply the same one.
//
// Text is only the first layer. Two spellings can name one directory
// without a link between them: on macOS `/System/Volumes/Data/Users/o`
// is `/Users/o` (a firmlink, which no real-path walk removes), and a
// case-insensitive volume adds letter case. So every refusing check also
// decides by file system identity (owner's ruling R2, correction 4,
// finding F1): the candidate path and each of its parents up to `/` are
// looked at with lstat, which opens nothing, and the candidate lies in an
// area when any of them has the area's device and inode. The lookup is
// injected; Domain decides on what it returns.
import { Array as Arr, Option, String, pipe } from "effect"

/**
 * What lstat(2) says identifies an entry: the device holding it and its
 * inode (owner's ruling R2), as exact 64-bit values. A JavaScript number
 * holds integers exactly only up to 2^53, so two inodes that differ past it
 * would compare equal as numbers (correction 5, finding F1).
 */
export interface FileIdentity {
  readonly device: bigint
  readonly inode: bigint
}

/**
 * The identity of the entry at an absolute path, read with lstat(2), which
 * neither follows a link at the path nor opens anything; none when nothing
 * is there or it cannot be read (owner's ruling R2).
 */
export type IdentityLookup = (path: string) => Option.Option<FileIdentity>

/** The separator of path components. */
const separator = "/"

/** An absolute path of plain components, none of them `.` or `..`. */
const plainAbsolutePath = /^(?:\/(?!\.\.?(?:\/|$))[A-Za-z0-9._+-]+)+$/

/**
 * Whether `path` is an absolute path of plain components
 * (`[A-Za-z0-9._+-]`), none of them `.` or `..` (dogfood-11 rulings 4
 * and 5; correction 2, finding F4).
 */
export const isPlainAbsolutePath = (path: string): boolean =>
  plainAbsolutePath.test(path)

/**
 * A path with its letter case folded (ruling R1): upper case, then lower
 * case, so letters whose upper case is shared, such as the long `ſ` and
 * `s`, fold together too. Used only to compare, never to name a path.
 */
export const foldedCase = (path: string): string =>
  String.toLowerCase(String.toUpperCase(path))

/** Whether two paths are equal ignoring letter case (ruling R1). */
export const sameIgnoringCase = (left: string, right: string): boolean =>
  foldedCase(left) === foldedCase(right)

/**
 * Whether `path` lies strictly under the directory `area`, ignoring
 * letter case (ruling R1): `/Users/o/WT/bin` lies under `/Users/o/wt`.
 */
export const strictlyUnderIgnoringCase = (
  path: string,
  area: string,
): boolean =>
  pipe(foldedCase(path), String.startsWith(`${foldedCase(area)}${separator}`))

/**
 * Whether `path` is `area` or lies under it, ignoring letter case (ruling
 * R1): the containment every refusing check of a launch with test
 * commands uses.
 */
export const liesInIgnoringCase = (path: string, area: string): boolean =>
  sameIgnoringCase(path, area) || strictlyUnderIgnoringCase(path, area)

/** Whether `path` begins with `prefix`, ignoring letter case (ruling R1). */
export const beginsWithIgnoringCase = (path: string, prefix: string): boolean =>
  pipe(foldedCase(path), String.startsWith(foldedCase(prefix)))

/**
 * Whether two identities name one entry: the same device and the same inode.
 */
export const sameIdentity =
  (left: FileIdentity) =>
  (right: FileIdentity): boolean =>
    left.device === right.device && left.inode === right.inode

/**
 * The absolute `path` itself and each of its parents up to `/`, by text,
 * nearest first: `/a/b` gives `/a/b`, `/a`, `/` (owner's ruling R2). Empty
 * components are dropped.
 */
export const selfAndAncestors = (path: string): ReadonlyArray<string> => {
  const components = Arr.filter(
    String.split(path, separator),
    String.isNonEmpty,
  )
  return Arr.makeBy(Arr.length(components) + 1, (dropped) =>
    joinedAbsolute(Arr.dropRight(components, dropped)),
  )
}

/**
 * Whether `path` is `area` or lies under it by file system identity
 * (owner's ruling R2): some existing one of `path` and its parents has the
 * device and inode `area` has. False when `area` has no identity, as when
 * nothing is there.
 */
export const liesInByIdentity =
  (identityOf: IdentityLookup) =>
  (path: string, area: string): boolean =>
    Option.match(identityOf(area), {
      onNone: () => false,
      onSome: (areaIdentity) =>
        hasAncestorWith(identityOf, selfAndAncestors(path), areaIdentity),
    })

/**
 * Whether `path` lies strictly under the entry with identity `root`: some
 * existing parent of it, not `path` itself, has that identity (owner's
 * ruling R2), the cache-root allowlist's test.
 */
export const strictlyUnderByIdentity = (
  identityOf: IdentityLookup,
  path: string,
  root: FileIdentity,
): boolean =>
  hasAncestorWith(identityOf, Arr.drop(selfAndAncestors(path), 1), root)

/**
 * The containment of every refusing check of a launch with test commands
 * (owner's rulings R1 and R2): `path` lies in `area` when it does by text
 * ignoring letter case, the first, fail-closed layer, or by file system
 * identity.
 */
export const liesInByTextOrIdentity =
  (identityOf: IdentityLookup) =>
  (path: string, area: string): boolean =>
    liesInIgnoringCase(path, area) || liesInByIdentity(identityOf)(path, area)

/** The absolute path of `components` under `/`. */
const joinedAbsolute = (components: ReadonlyArray<string>): string =>
  `${separator}${Arr.join(components, separator)}`

/** Whether any of `paths` that exists has the identity `wanted`. */
const hasAncestorWith = (
  identityOf: IdentityLookup,
  paths: ReadonlyArray<string>,
  wanted: FileIdentity,
): boolean =>
  Arr.some(paths, (path) =>
    Option.exists(identityOf(path), sameIdentity(wanted)),
  )
