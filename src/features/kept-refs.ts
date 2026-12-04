// What status shows about snapshots kept by ref (dogfood-8 owner ruling
// 6), judged from the listed refs and the log alone: every ref under
// `refs/tarlatan/` grouped by session id, git's listing joined with the
// loose refs it skipped as unresolved (review 2 F2), each with the point
// its name reads as and whether it is an orphan, a ref no `SnapshotKept` names;
// whether the listing is complete for the repository's ref storage
// (review 3 F3); and the attempts of the open session with no kept end
// tree, finished or not. Pure.
import { Array as Arr, Match, Option, Order, Record, Schema } from "effect"
import { OpId, type Revision } from "../domain/ids.ts"
import {
  filesRefStorage,
  KeptAtEnd,
  KeptRef,
  type KeptRefEntry,
  type KeptRefReading,
  keptRefRoot,
  ListedRef,
  type NamedRef,
  type SessionKeptRefs,
  UnresolvedRef,
} from "../domain/kept-snapshots.ts"
import type { SnapshotKept } from "../domain/session-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { isKeptAt } from "./kept-trees.ts"
import { sessionIdOf, pointOfRef } from "./kept-ref-points.ts"
export { pointOfRef } from "./kept-ref-points.ts"

export {
  liesUnder,
  looseDirectoriesOf,
  guardedDirectoriesOf,
  reflogDirectoriesOf,
  hasDotSegment,
  namesAsWritten,
  linkedCommonDirText,
  worktreesDirectory,
  isLinkedGitDirOf,
} from "./kept-ref-paths.ts"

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
      `the repository keeps its refs in ${name} storage, where git lists ` +
      "no ref that resolves to no object, so a dangling symbolic ref " +
      `under ${keptRefRoot} may be missing`,
  )

/**
 * A ref's commit's tree; none for one that points at no commit or resolves to
 * nothing.
 */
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
