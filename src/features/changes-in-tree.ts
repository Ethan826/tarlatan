// Which changes logged since the review a tree holds (finding F3 of review
// mxdipt2p-ex8mkr; findings F1 and F2 of review mxdjoba3-z7tiuj;
// dogfood-25 owner rulings 1 and 5). A tree holds a change when it is the
// tree the change produced (its `to`), or when the change lies on a chain of
// logged changes from a base tree, such as the reviewed tree, to it. A
// chain starts at its base and ends at its tree: it never returns to the
// base or goes on from the tree. So after a back-up to the review the
// reviewed tree holds none of the changes away from it, a revert back to
// it is held, and an edit logged again after a back-up is held twice. The
// briefs list every change as history and say of each only this.
import { Array as Arr, HashSet, Option, Record } from "effect"
import type { ChangeTrees } from "../domain/change-events.ts"
import type { SnapshotKept } from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
} from "../domain/kept-points.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { keptAt } from "./kept-trees.ts"

/**
 * The changes a review's two trees hold, by operation, in log order: the
 * tree under review (`inTree`) and the tree the reviewed edit started from
 * (`inStart`).
 */
export interface ReviewHeld {
  readonly inTree: ReadonlyArray<OpId>
  readonly inStart: ReadonlyArray<OpId>
}

/**
 * The trees reached so far in one direction, and those the last layer
 * added, whose changes the next layer follows.
 */
interface Reach {
  readonly reached: HashSet.HashSet<Revision>
  readonly frontier: ReadonlyArray<Revision>
}

/**
 * The operations, in log order, of the changes among `edges` that `tree`
 * holds: each whose `to` is `tree`, and each on a chain from one of
 * `bases` to `tree`. With no base, only the first kind.
 */
export const changesHeldBy = (
  edges: ReadonlyArray<ChangeTrees>,
  bases: ReadonlyArray<Revision>,
  tree: Revision,
): ReadonlyArray<OpId> => {
  const onChain = Arr.reduce(bases, HashSet.empty<OpId>(), (held, base) =>
    HashSet.union(held, chainFrom(edges, base, tree)),
  )
  return Arr.map(
    Arr.filter(
      edges,
      (edge) => edge.to === tree || HashSet.has(onChain, edge.opId),
    ),
    opIdOf,
  )
}

/**
 * The changes logged since the review that `tree` holds, the reviewed tree
 * as the base (the correction brief's marking); with no reviewed tree,
 * only those whose `to` is `tree`.
 */
export const changesInTreeOf = (
  session: OpenSession,
  tree: Revision,
): ReadonlyArray<OpId> =>
  changesHeldBy(
    session.postReviewTrees,
    Option.toArray(session.reviewedTree),
    tree,
  )

/**
 * What a review brief says of the changes it shows (finding F1 of review
 * mxdjoba3-z7tiuj): those `tree`, under review, holds, from the reviewed
 * tree (the open's, for a first review) or from the end of the reviewed
 * edit `editOpId`; and those the edit's start holds, from the reviewed tree
 * or the open's. A tree not kept is no base, and a start not kept holds
 * none.
 */
export const reviewChangesHeldOf = (
  session: OpenSession,
  kept: ReadonlyArray<SnapshotKept>,
  editOpId: OpId,
  tree: Revision,
): ReviewHeld => {
  const keptTree = (point: KeptPoint) =>
    Option.map(keptAt(session, point, kept), (snapshot) => snapshot.tree)
  const since = Option.toArray(
    Option.orElse(session.reviewedTree, () => keptTree(new KeptAtOpen())),
  )
  const end = Option.toArray(keptTree(new KeptAtEnd({ opId: editOpId })))
  const edges = session.postReviewTrees
  return {
    inTree: changesHeldBy(edges, Arr.appendAll(since, end), tree),
    inStart: Option.match(keptTree(new KeptAtStart({ opId: editOpId })), {
      onNone: () => Arr.empty(),
      onSome: (start) => changesHeldBy(edges, since, start),
    }),
  }
}

/**
 * The changes on a chain from `base` to `tree`: of the changes that neither
 * return to `base` nor go on from `tree`, each whose `from` the base reaches
 * and whose `to` reaches the tree. None when `base` is `tree`.
 */
const chainFrom = (
  edges: ReadonlyArray<ChangeTrees>,
  base: Revision,
  tree: Revision,
): HashSet.HashSet<OpId> => {
  const kept = Arr.filter(
    edges,
    (edge) => edge.to !== base && edge.from !== tree,
  )
  const forward = reachFrom(base, Arr.groupBy(kept, fromOf), toOf, kept)
  const backward = reachFrom(tree, Arr.groupBy(kept, toOf), fromOf, kept)
  return HashSet.fromIterable(
    Arr.map(
      Arr.filter(
        kept,
        (edge) =>
          HashSet.has(forward, edge.from) && HashSet.has(backward, edge.to),
      ),
      opIdOf,
    ),
  )
}

/**
 * Every tree `start` reaches over `edges`, filed by the tree they leave
 * (`byTree`) and followed to `next`: one layer per change at most, each
 * tree's changes followed once, and nothing recurses, so a chain of any
 * length is walked within the stack.
 */
const reachFrom = (
  start: Revision,
  byTree: Record.ReadonlyRecord<string, ReadonlyArray<ChangeTrees>>,
  next: (edge: ChangeTrees) => Revision,
  edges: ReadonlyArray<ChangeTrees>,
): HashSet.HashSet<Revision> =>
  Arr.reduce(
    edges,
    { reached: HashSet.make(start), frontier: [start] },
    (reach: Reach): Reach =>
      Arr.isReadonlyArrayEmpty(reach.frontier)
        ? reach
        : nextLayer(reach, byTree, next),
  ).reached

/** The trees the frontier's changes reach that were not reached before. */
const nextLayer = (
  reach: Reach,
  byTree: Record.ReadonlyRecord<string, ReadonlyArray<ChangeTrees>>,
  next: (edge: ChangeTrees) => Revision,
): Reach => {
  const fresh = HashSet.difference(
    HashSet.fromIterable(
      Arr.flatMap(reach.frontier, (tree) =>
        Arr.map(
          Option.getOrElse(Record.get(byTree, tree), () => Arr.empty()),
          next,
        ),
      ),
    ),
    reach.reached,
  )
  return {
    reached: HashSet.union(reach.reached, fresh),
    frontier: Arr.fromIterable(fresh),
  }
}

/** A change's operation. */
const opIdOf = (edge: ChangeTrees): OpId => edge.opId

/** A change's `from`. */
const fromOf = (edge: ChangeTrees): Revision => edge.from

/** A change's `to`. */
const toOf = (edge: ChangeTrees): Revision => edge.to
