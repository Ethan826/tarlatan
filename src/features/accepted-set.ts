// The accepted set (shared session record design, section 5; dogfood-25
// owner ruling 1): the trees `correct`, the re-review after an overrule or,
// since dogfood-56, a settlement (ruling 1), and `close --finished`
// accept, computed from the open session alone so that
// every caller of the rules, `next` among them, gets the same set
// (coordinator ruling R1).
import { Array as Arr, HashSet, Option, Record } from "effect"
import type { ChangeTrees } from "../domain/change-events.ts"
import type { Revision } from "../domain/ids.ts"
import type { OpenSession } from "../domain/session-state.ts"

/**
 * One layer of the walk from the reviewed tree: every tree reached so
 * far, and the trees the last layer added, whose changes the next layer
 * follows.
 */
interface Reach {
  readonly reached: HashSet.HashSet<Revision>
  readonly frontier: ReadonlyArray<Revision>
}

/**
 * The accepted set of `session`: the smallest set of trees that holds the
 * reviewed tree and, for every change logged since its review
 * (`postReviewTrees`) whose `from` is in the set, its `to`, whatever the
 * changes' order. Empty with no reviewed tree. Not a field of the state,
 * so status does not show it. The trees come in no set order.
 */
export const acceptedTreesOf = (
  session: OpenSession,
): ReadonlyArray<Revision> =>
  Option.match(session.reviewedTree, {
    onNone: () => Arr.empty(),
    onSome: (reviewed) =>
      Arr.fromIterable(reachedFrom(reviewed, session.postReviewTrees)),
  })

/**
 * Every tree reached from `reviewed` by following `edges` from `from` to
 * `to`: a walk by layers, each following the changes of the trees the
 * last layer added. Each layer that adds a tree adds one that some
 * change's `to` names, so one layer per change reaches them all; a layer
 * after the last is empty and costs nothing. Each tree's changes are
 * followed once, found by their `from` in one grouping, so the walk is
 * linear in the changes and needs no recursion (finding F4 of review
 * mxdgizrc-u04zr5).
 */
const reachedFrom = (
  reviewed: Revision,
  edges: ReadonlyArray<ChangeTrees>,
): HashSet.HashSet<Revision> => {
  const byFrom = Arr.groupBy(edges, fromOf)
  const followed = (reach: Reach): Reach => nextLayer(byFrom, reach)
  const start: Reach = {
    reached: HashSet.make(reviewed),
    frontier: [reviewed],
  }
  return Arr.reduce(edges, start, followed).reached
}

/** A change's `from`, the key its tree group is filed under. */
const fromOf = (edge: ChangeTrees): Revision => edge.from

/**
 * The next layer of the walk: the `to` of every change from a tree of the
 * frontier, less those already reached.
 */
const nextLayer = (
  byFrom: Record.ReadonlyRecord<string, ReadonlyArray<ChangeTrees>>,
  reach: Reach,
): Reach => {
  const changesFrom = (tree: Revision): ReadonlyArray<Revision> =>
    Option.match(Record.get(byFrom, tree), {
      onNone: () => Arr.empty(),
      onSome: (group) => Arr.map(group, toOf),
    })
  const added = HashSet.difference(
    HashSet.fromIterable(Arr.flatMap(reach.frontier, changesFrom)),
    reach.reached,
  )
  return {
    reached: HashSet.union(reach.reached, added),
    frontier: Arr.fromIterable(added),
  }
}

/** A change's `to`. */
const toOf = (edge: ChangeTrees): Revision => edge.to
