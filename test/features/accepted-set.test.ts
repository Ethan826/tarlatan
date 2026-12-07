// The accepted set (design section 5; dogfood-25 owner ruling 1):
// `acceptedTreesOf` against the reference fixed point of
// accepted-set-run.ts at every prefix of generated logs, and on hand-built
// logs that hold each witness the task names, so a forward pass, a change
// before the review counted, only the last change counted, or the cutoff
// taken from the latest review of the tree each fails here.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Order, String as Str } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Revision } from "../../src/domain/ids.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import { emptySession } from "./open-session-fixtures.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SessionId } from "../../src/domain/session.ts"
import { acceptedTreesOf } from "../../src/features/accepted-set.ts"
import { foldSession } from "../../src/features/session.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import {
  acceptedChoices,
  acceptedRuns,
  acceptedSeed,
  poolTree,
  prefixesOf,
  referenceAccepted,
} from "./accepted-set-run.ts"
import { changeOpId, changeRecorded } from "./line-changes.ts"
import { backedUp, backUpRequested, toAttempt } from "./line-requests.ts"
import {
  approved,
  finished,
  hash,
  intended,
  opened,
} from "./session-fixtures.ts"

/**
 * The accepted set of the session `log` folds to, from the state alone, as
 * a sorted list; empty with no session open.
 */
const accepted = (log: ReadonlyArray<ProjectEvent>) =>
  Arr.sort(
    Option.match(openSessionOf(foldSession(log).state), {
      onNone: () => [],
      onSome: acceptedTreesOf,
    }),
    Order.String,
  )

/** The reference's accepted set after `log`, as a sorted list. */
const reference = (log: ReadonlyArray<ProjectEvent>) =>
  Arr.sort(referenceAccepted(log), Order.String)

const r = poolTree(0)
const a = poolTree(1)
const b = poolTree(2)
const c = poolTree(3)
const d = poolTree(4)

/** Attempt 1 implemented, then review 2 handed `tree`, asking for changes. */
const reviewedOn = (tree: Revision): ReadonlyArray<ProjectEvent> => [
  opened(),
  intended(1),
  finished(1, new Success()),
  approved(1, Roles.Reviewer, tree),
  intended(2, Roles.Reviewer),
  finished(2, new ChangesRequested()),
]

/** Change `k` of another session, from `from` to `to`. */
const foreign = (k: number, from: Revision, to: Revision) =>
  new ChangeRecorded({
    sessionId: SessionId.make("s-0"),
    opId: changeOpId(k),
    by: ChangeAuthors.Owner,
    note: "elsewhere",
    from,
    to,
    paths: [],
    patchFile: "/state/s-0.change.patch",
    patchDigest: hash,
  })

describe("the accepted set (dogfood-25 owner ruling 1)", () => {
  it.prop(
    "equals the reference fixed point at every prefix of generated logs",
    { choices: acceptedChoices },
    ({ choices }) => {
      Arr.forEach(prefixesOf(choices), (log) => {
        expect(accepted(log)).toEqual(reference(log))
      })
      return true
    },
    { arbitrary: { runs: acceptedRuns, seed: acceptedSeed } },
  )

  it("holds a chain and a revert from the reviewed tree", () => {
    const log = [
      ...reviewedOn(r),
      changeRecorded(1, r, a),
      changeRecorded(2, a, b),
      changeRecorded(3, b, r),
    ]
    expect(accepted(log)).toEqual(Arr.sort([r, a, b], Order.String))
    expect(accepted(log)).toEqual(reference(log))
  })

  it("accepts B when A -> B is logged before R -> A, not in one pass", () => {
    const log = [
      ...reviewedOn(r),
      changeRecorded(1, a, b),
      changeRecorded(2, r, a),
    ]
    expect(accepted(log)).toEqual(Arr.sort([r, a, b], Order.String))
  })

  it("leaves out a component not reachable from the reviewed tree", () => {
    const log = [...reviewedOn(r), changeRecorded(1, c, d)]
    expect(accepted(log)).toEqual([r])
  })

  it("leaves out a change logged before the review", () => {
    const log = [
      opened(),
      intended(1),
      finished(1, new Success()),
      changeRecorded(1, r, a),
      approved(1, Roles.Reviewer, r),
      intended(2, Roles.Reviewer),
      finished(2, new ChangesRequested()),
      changeRecorded(2, a, b),
    ]
    expect(accepted(log)).toEqual([r])
  })

  it("counts every change, not only the last", () => {
    const log = [
      ...reviewedOn(r),
      changeRecorded(1, r, a),
      changeRecorded(2, c, d),
    ]
    expect(accepted(log)).toEqual(Arr.sort([r, a], Order.String))
  })

  it("takes the cutoff from the selected review, not the tree's latest", () => {
    const log = [
      ...reviewedOn(r),
      changeRecorded(1, r, a),
      approved(2, Roles.Reviewer, r),
      intended(3, Roles.Reviewer),
      finished(3, new ChangesRequested()),
      backUpRequested(toAttempt(2)),
      backedUp(toAttempt(2)),
    ]
    expect(accepted(log)).toEqual(Arr.sort([r, a], Order.String))
    expect(accepted(log)).toEqual(reference(log))
  })

  it("after a back-up past a newer review, counts from the earlier one", () => {
    const log = [
      ...reviewedOn(r),
      changeRecorded(1, r, a),
      approved(2, Roles.Reviewer, a),
      intended(3, Roles.Reviewer),
      finished(3, new ChangesRequested()),
      changeRecorded(2, a, b),
      backUpRequested(toAttempt(2)),
      backedUp(toAttempt(2)),
    ]
    expect(accepted(log)).toEqual(Arr.sort([r, a, b], Order.String))
    expect(accepted(log)).toEqual(reference(log))
  })

  it("ignores another session's changes", () => {
    const log = [...reviewedOn(r), foreign(1, r, a)]
    expect(accepted(log)).toEqual([r])
  })

  it("is empty with no review", () => {
    const log = [opened(), intended(1), changeRecorded(1, r, a)]
    expect(accepted(log)).toEqual([])
  })

  // Finding F4 of review mxdgizrc-u04zr5: a chain logged in reverse, so a
  // pass over the changes adds one tree each time, must neither exhaust
  // the stack nor take a pass per tree.
  it("walks a long chain logged in reverse", () => {
    const chain = Arr.makeBy(longChain + 1, chainTree)
    const edges = Arr.reverse(Arr.map(Arr.drop(chain, 1), chainEdge))
    const session: OpenSession = {
      ...emptySession,
      reviewedTree: Option.some(chainTree(0)),
      postReviewTrees: edges,
    }
    const trees = acceptedTreesOf(session)
    expect(trees).toHaveLength(longChain + 1)
    expect(Arr.contains(trees, chainTree(longChain))).toBe(true)
  })
})

/** The length of the long chain: past any stack depth, one tree per change. */
const longChain = 20_000

/** Tree `i` of the long chain, distinct from every pool and fixture tree. */
const chainTree = (i: number) => Revision.make(Str.padStart(40, "e")(String(i)))

/** The change of the long chain that reaches `to`, from the tree before. */
const chainEdge = (to: Revision, k: number) => ({
  opId: changeOpId(k),
  from: chainTree(k),
  to,
})
