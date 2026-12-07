// Which changes logged since the review a tree holds (finding F3 of review
// mxdipt2p-ex8mkr; finding F2 of review mxdjoba3-z7tiuj): a change whose
// `to` is the tree, or one on a chain of logged changes from the reviewed
// tree to the tree, in log order. A chain starts at the reviewed tree and
// ends at the tree, so a change back to the reviewed tree or onward from
// the tree is on none. The reviewed tree itself, as after a back-up to the
// review, holds none of the changes away from it; a revert back to it is
// held, as is an edit logged again after a back-up.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, String as Str } from "effect"
import type { ChangeTrees } from "../../src/domain/change-events.ts"
import { Revision } from "../../src/domain/ids.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import {
  changesHeldBy,
  changesInTreeOf,
} from "../../src/features/changes-in-tree.ts"
import { changeOpId } from "./line-changes.ts"
import { emptySession } from "./open-session-fixtures.ts"

/** Tree `name`, as forty of its letter. */
const treeOf = (name: string) => Revision.make(name.repeat(40))

const r = treeOf("a")
const a = treeOf("b")
const b = treeOf("c")
const c = treeOf("d")
const d = treeOf("f")

/** Change `k` from `from` to `to`. */
const edge = (k: number, from: Revision, to: Revision): ChangeTrees => ({
  opId: changeOpId(k),
  from,
  to,
})

/** A session reviewed on `r` with `edges` logged since, in log order. */
const sessionWith = (edges: ReadonlyArray<ChangeTrees>): OpenSession => ({
  ...emptySession,
  reviewedTree: Option.some(r),
  postReviewTrees: edges,
})

/** The changes `tree` holds after `edges`, by their numbers' operations. */
const held = (edges: ReadonlyArray<ChangeTrees>, tree: Revision) =>
  changesInTreeOf(sessionWith(edges), tree)

/** The operations of changes `ks`. */
const ops = (...ks: ReadonlyArray<number>) => Arr.map(ks, changeOpId)

describe("the changes a tree holds (F3, F2)", () => {
  it("is none on the reviewed tree, as after a back-up to the review", () => {
    expect(held([edge(1, r, a), edge(2, a, b)], r)).toEqual([])
  })

  it("is the chain from the reviewed tree, in log order", () => {
    expect(held([edge(1, r, a), edge(2, a, b)], b)).toEqual(ops(1, 2))
    expect(held([edge(1, a, b), edge(2, r, a)], b)).toEqual(ops(1, 2))
  })

  it("holds a revert back to the reviewed tree, not what it reverted", () => {
    expect(held([edge(1, r, a), edge(2, a, r)], r)).toEqual(ops(2))
  })

  it("holds an edit logged again after a back-up, and the first log", () => {
    expect(held([edge(1, r, a), edge(2, r, a)], a)).toEqual(ops(1, 2))
    const reverted = [edge(1, r, a), edge(2, a, r), edge(3, r, a)]
    expect(held(reverted, a)).toEqual(ops(1, 3))
  })

  it("holds no change onward from the tree", () => {
    const edges = [edge(1, r, a), edge(2, a, b), edge(3, b, a)]
    expect(held(edges, a)).toEqual(ops(1, 3))
  })

  it("holds a detour on a chain that goes on to the tree", () => {
    const edges = [edge(1, r, a), edge(2, a, b), edge(3, b, a), edge(4, a, c)]
    expect(held(edges, c)).toEqual(ops(1, 2, 3, 4))
  })

  it("holds off a chain only a change whose tree is the tree", () => {
    expect(held([edge(1, r, a), edge(2, b, c), edge(3, c, d)], d)).toEqual(
      ops(3),
    )
    expect(held([edge(1, r, a), edge(2, b, c)], b)).toEqual([])
  })

  it("with no review, holds only a change whose tree is the tree", () => {
    const unreviewed: OpenSession = {
      ...sessionWith([edge(1, r, a), edge(2, a, b)]),
      reviewedTree: Option.none(),
    }
    expect(changesInTreeOf(unreviewed, b)).toEqual(ops(2))
  })

  it("joins the chains from every base given", () => {
    const edges = [edge(1, r, a), edge(2, b, c), edge(3, c, d)]
    expect(changesHeldBy(edges, [r, b], d)).toEqual(ops(2, 3))
    expect(changesHeldBy(edges, [r, b], a)).toEqual(ops(1))
    expect(changesHeldBy(edges, [], d)).toEqual(ops(3))
  })

  it("walks a long chain logged in reverse", () => {
    const chain = Arr.makeBy(longChain + 1, chainTree)
    const edges = Arr.reverse(
      Arr.map(Arr.drop(chain, 1), (to, k) => edge(k, chainTree(k), to)),
    )
    const session: OpenSession = {
      ...emptySession,
      reviewedTree: Option.some(chainTree(0)),
      postReviewTrees: edges,
    }
    const chainHeld = changesInTreeOf(session, chainTree(longChain))
    expect(chainHeld).toHaveLength(longChain)
    expect(Arr.head(chainHeld)).toEqual(Option.some(changeOpId(longChain - 1)))
    expect(Arr.last(chainHeld)).toEqual(Option.some(changeOpId(0)))
  })
})

/** The length of the long chain: past any stack depth. */
const longChain = 20_000

/** Tree `i` of the long chain, distinct from the trees above. */
const chainTree = (i: number) => Revision.make(Str.padStart(40, "e")(String(i)))
