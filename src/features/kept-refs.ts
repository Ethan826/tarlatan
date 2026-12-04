// What status shows about snapshots kept by ref (dogfood-8 owner ruling
// 6), judged from the listed refs and the log alone: every ref under
// `refs/tarlatan/` grouped by session id, git's listing joined with the
// loose refs it skipped as unresolved (review 2 F2), each with the point
// its name reads as and whether it is an orphan, a ref no `SnapshotKept` names;
// whether the listing is complete for the repository's ref storage
// (review 3 F3); and the attempts of the open session with no kept end
// tree, finished or not. Pure.
import {
  Array as Arr,
  Match,
  Option,
  Order,
  Record,
  Schema,
  String,
} from "effect"
import { OpId, type Revision } from "../domain/ids.ts"
import {
  filesRefStorage,
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
  KeptRef,
  type KeptRefEntry,
  type KeptRefReading,
  KeptRefSegments,
  keptRefRoot,
  ListedRef,
  type NamedRef,
  type SessionKeptRefs,
  UnresolvedRef,
} from "../domain/kept-snapshots.ts"
import type { SnapshotKept } from "../domain/session-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { isKeptAt } from "./kept-trees.ts"

/** The separator between a ref's segments. */
const segmentSeparator = "/"

const decodeOpId = Schema.decodeUnknownOption(OpId)

/** The segments of an open ref: the session id and `open`. */
const openDepth = 2

/** The segments of an attempt's ref: the session id, the operation and `start` or `end`. */
const attemptDepth = 3

/** The index of a ref's second segment after the root: `open`, or an attempt's operation. */
const secondIndex = 1

/** The index of an attempt ref's third segment: `start` or `end`. */
const thirdIndex = 2

/** A ref's segments after `refs/tarlatan/`. */
const segmentsOf = (ref: string): ReadonlyArray<string> =>
  String.split(String.slice(String.length(keptRefRoot))(ref), segmentSeparator)

/** The session id a ref sits under: its first segment after `refs/tarlatan/`. */
const sessionIdOf = (ref: string): string =>
  Option.getOrElse(Arr.head(segmentsOf(ref)), () => "")

/**
 * The point a ref's name reads as, by the writer's segments
 * ({@link KeptRefSegments}): `<sessionId>/open`, `<sessionId>/<opId>/start`
 * or `<sessionId>/<opId>/end`; none for any other shape.
 */
export const pointOfRef = (ref: string): Option.Option<KeptPoint> => {
  const segments = segmentsOf(ref)
  if (Arr.length(segments) === openDepth) {
    return Arr.get(segments, secondIndex).pipe(
      Option.filter((last) => last === KeptRefSegments.Open),
      Option.map(() => new KeptAtOpen()),
    )
  }
  if (Arr.length(segments) !== attemptDepth) return Option.none()
  return Option.flatMap(
    Option.all({
      opId: Option.flatMap(Arr.get(segments, secondIndex), decodeOpId),
      last: Arr.get(segments, thirdIndex),
    }),
    attemptPoint,
  )
}

/** An attempt's point from its operation and its last segment. */
const attemptPoint = ({
  opId,
  last,
}: {
  readonly opId: OpId
  readonly last: string
}): Option.Option<KeptPoint> =>
  last === KeptRefSegments.Start
    ? Option.some(new KeptAtStart({ opId }))
    : last === KeptRefSegments.End
      ? Option.some(new KeptAtEnd({ opId }))
      : Option.none()

/** Refs in name order, as git sorts its listing. */
const byRef = Order.mapInput(Order.String, (entry: KeptRefEntry) => entry.ref)

const decodeKeptRef = Schema.decodeUnknownOption(KeptRef)

/**
 * The loose names of `loose` that git did not list in `listed`: the
 * candidates for unresolved refs, which the caller checks as ref names
 * before {@link withUnresolvedRefs} (review 3 F4). A ref git listed by name
 * counts as listed whether its object exists or not (dogfood-8a3 ruling
 * 1).
 */
export const unlistedLooseNames = (
  listed: ReadonlyArray<KeptRefEntry>,
  loose: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const names = Arr.map(listed, (entry) => entry.ref)
  return Arr.filter(loose, (ref) => !Arr.contains(names, ref))
}

/**
 * The refs git listed, `listed`, with each loose ref name of `loose` that
 * git did not list as an {@link UnresolvedRef}, all in name order (review
 * 2 F2): `for-each-ref` can omit a dangling symbolic ref, which resolves
 * to no id, so its file alone shows it. A direct ref whose object is
 * missing still has an id, and git can list it by name and that id, so
 * `listed` may already hold it as an unresolved ref (dogfood-8a3 ruling
 * 1). A loose name that is
 * not a kept ref's name, such as a file whose name holds a newline, is no
 * ref and is left out, never thrown (review 3 F4); the caller has already
 * left out every name `git check-ref-format` rejects.
 */
export const withUnresolvedRefs = (
  listed: ReadonlyArray<KeptRefEntry>,
  loose: ReadonlyArray<string>,
): ReadonlyArray<KeptRefEntry> => {
  const unresolved = Arr.map(
    Arr.getSomes(
      Arr.map(unlistedLooseNames(listed, loose), (name) => decodeKeptRef(name)),
    ),
    (ref) => new UnresolvedRef({ ref }),
  )
  return Arr.sort(Arr.appendAll(listed, unresolved), byRef)
}

/**
 * The ref `name`, a loose name `for-each-ref` omitted, as git resolved it
 * by name (review F3B): pointing at `object`, with `tree` when that object
 * is a commit. None when `name` is no kept ref's name.
 */
export const resolvedLooseRef = (
  name: string,
  object: Revision,
  tree: Option.Option<Revision>,
): Option.Option<ListedRef> =>
  Option.map(decodeKeptRef(name), (ref) => new ListedRef({ ref, object, tree }))

/**
 * The entry of `named`, one ref `for-each-ref` named with its object id
 * (dogfood-8a3 ruling 1), from what the per-ref lookup `found` of that
 * object gave: none when the object is missing, and the ref is then an
 * {@link UnresolvedRef} that keeps the listed id, which a finished close
 * deletes it with as the old value (dogfood-8a4 F1); otherwise the tree
 * the ref's own commit records, none for a ref that points at a tree, a
 * blob or a tag (dogfood-8 owner rulings 5 and 6), and the ref is a
 * {@link ListedRef}.
 */
export const entryOfNamed = (
  named: NamedRef,
  found: Option.Option<Option.Option<Revision>>,
): KeptRefEntry =>
  Option.match(found, {
    onNone: () =>
      new UnresolvedRef({ ref: named.ref, object: Option.some(named.object) }),
    onSome: (tree) =>
      new ListedRef({ ref: named.ref, object: named.object, tree }),
  })

/** A path segment that names its own directory. */
const currentSegment = "."

/** A path segment that names the parent directory. */
const parentSegment = ".."

/** A path's segments with empty and `.` segments dropped and each `..` removing the one before it. */
const normalizedSegments = (path: string): ReadonlyArray<string> =>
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
const refsDirectoryDepth = 1

/** The directory, relative to the common git directory, that holds the files backend's reflogs. */
const logsDirectory = "logs"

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

/** Whether `path` holds a `.` or `..` segment, which git would resolve against the file system. */
export const hasDotSegment = (path: string): boolean =>
  Arr.some(
    String.split(path, segmentSeparator),
    (segment) => segment === currentSegment || segment === parentSegment,
  )

/** `path` without one trailing slash. */
const withoutTrailingSlash = (path: string): string =>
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

/** The directory under the common git directory that holds each linked worktree's git directory. */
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
  const base = `${withoutTrailingSlash(recorded)}${segmentSeparator}${worktreesDirectory}${segmentSeparator}`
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

/**
 * Why a listing of kept refs may miss a ref in a repository whose ref
 * storage is `storage` (as `git rev-parse --show-ref-format` prints it;
 * none reads as the files backend, git's default), or none when it is
 * complete (review 3 F3).
 * On the files backend a ref `for-each-ref` skips is still a loose file
 * that the listing reads. On any other backend, such as `reftable`, git
 * 2.50 documents no command that lists a ref that resolves to no object:
 * `for-each-ref` and `show-ref` skip it, and `symbolic-ref` and `show-ref
 * --exists` need its name. So a dangling symbolic ref may be missing.
 */
export const listingGap = (
  storage: Option.Option<string>,
): Option.Option<string> =>
  Option.map(
    Option.filter(storage, (name) => name !== filesRefStorage),
    (name) =>
      `the repository keeps its refs in ${name} storage, where git lists no ref that resolves to no object, so a dangling symbolic ref under ${keptRefRoot} may be missing`,
  )

/** A ref's commit's tree; none for one that points at no commit or resolves to nothing. */
const treeOf = (entry: KeptRefEntry): Option.Option<Revision> =>
  Match.valueTags(entry, {
    ListedRef: (listed) => listed.tree,
    UnresolvedRef: () => Option.none(),
  })

/**
 * Every ref grouped by session id, in name order, each marked an orphan
 * when no `SnapshotKept` of `kept`, from the whole log, names it. An
 * unresolved ref shows with no tree.
 */
export const keptRefsBySession = (
  listed: ReadonlyArray<KeptRefEntry>,
  kept: ReadonlyArray<SnapshotKept>,
): ReadonlyArray<SessionKeptRefs> => {
  const recorded = Arr.map(kept, (event) => event.ref)
  const readings = Arr.map(listed, (entry): KeptRefReading => ({
    ref: entry.ref,
    tree: treeOf(entry),
    point: pointOfRef(entry.ref),
    orphan: !Arr.contains(recorded, entry.ref),
  }))
  return Arr.map(
    Record.toEntries(
      Arr.groupBy(readings, (reading) => sessionIdOf(reading.ref)),
    ),
    ([sessionId, refs]) => ({
      sessionId,
      refs,
    }),
  )
}

/**
 * The operations of every attempt of the open session with no
 * `SnapshotKept(KeptAtEnd)` of that session in `kept`, in log order
 * (dogfood-8 owner ruling 6): a finished attempt whose end snapshot or
 * ref failed, an interrupted one whose batch F was never appended, one
 * the owner attested ended, and one still running, which has none yet. A
 * back-up cannot return to the end of any of them. It asks `isKeptAt`,
 * the predicate `back-up`'s own lookup asks (dogfood-8c owner ruling 5).
 */
export const attemptsWithoutEndTree = (
  session: OpenSession,
  kept: ReadonlyArray<SnapshotKept>,
): ReadonlyArray<OpId> =>
  Arr.filter(
    Arr.map(session.attempts, (attempt) => attempt.intent.opId),
    (opId) =>
      !Arr.some(
        kept,
        isKeptAt(session.opened.sessionId, new KeptAtEnd({ opId })),
      ),
  )
