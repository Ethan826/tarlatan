// The byte budget renders once (carried from dogfood-25, F2; dogfood-26
// ruling 9): `fittedBrief` measures each patch's inline block and pointer
// once and adds the sizes up, with no computed range bound, instead of
// rendering the brief again per pointer. At 500 eligible patches of three
// sizes, so most ties are broken by log order, it calls `render` once and
// gives exactly the brief a reference gives: the fewest pointers, largest
// first and the later change first among equal sizes, that fit, found here
// by a binary search over real renders. When even every pointer does not
// fit, it still renders once and fails with that brief's bytes.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Order, Result } from "effect"
import { TextEncoder } from "node:util"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { briefBytes, fittedBrief } from "../../src/format/brief-budget.ts"
import type {
  LoggedChange,
  ReviewChanges,
} from "../../src/format/brief-changes.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

const reviewed = Revision.make("9".repeat(40))

/** How many eligible patches the brief holds. */
const patchCount = 500

/**
 * Change `k`, logged by the owner on `g.txt`, with a short note and patch
 * file, so 500 of them fit the budget as pointers (correction F12).
 */
const change = (k: number) =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(`op-c${String(k)}`),
    by: ChangeAuthors.Owner,
    note: `n${String(k)}`,
    from: reviewed,
    to: tree,
    paths: [{ path: "g.txt", status: PathChangeStatuses.Modified }],
    patchFile: `/s/${String(k)}.patch`,
    patchDigest: hash,
  })

/** A patch of `count` lines of 81 bytes each. */
const patchOf = (count: number) =>
  new TextEncoder().encode(
    Arr.join(
      Arr.makeBy(count, () => `+${"x".repeat(79)}\n`),
      "",
    ),
  )

/** Change `i + 1`, its patch of 5, 6 or 7 lines as `i` runs on. */
const loggedAt = (i: number): LoggedChange => ({
  change: change(i + 1),
  patch: patchOf(5 + (i % 3)),
})

/** The changes, each held by the tree under review (the shortest remark). */
const changes = Arr.makeBy(patchCount, loggedAt)

/** 500 changes whose patches hold 5, 6 or 7 lines in turn. */
const logged: ReviewChanges = {
  changes,
  utf8: strictUtf8,
  inTree: Arr.map(changes, (each) => each.change.opId),
  inStart: [],
}

/** The review brief over `task` for `given`. */
const reviewOver = (task: string) => (given: ReviewChanges) =>
  reviewBrief({ ...reviewInput, task, loggedChanges: given })

/** A logged change with its place in the log. */
interface Indexed {
  readonly logged: LoggedChange
  readonly index: number
}

/** A brief's render. */
type Render = (given: ReviewChanges) => string

/** An indexed change's patch size. */
const sizeOf = (it: Indexed) => it.logged.patch.byteLength

/** An indexed change's place in the log. */
const placeOf = (it: Indexed) => it.index

/** The reference order: largest first, then the later change first. */
const referenceOrder = Order.combine(
  Order.flip(Order.mapInput(Order.Number, sizeOf)),
  Order.flip(Order.mapInput(Order.Number, placeOf)),
)

/** A change with its place in the log. */
const indexed = (each: LoggedChange, index: number): Indexed => ({
  logged: each,
  index,
})

/** An indexed change's operation. */
const opIdOf = (it: Indexed) => it.logged.change.opId

/** The operations in the reference order. */
const ordered = Arr.map(
  Arr.sort(Arr.map(logged.changes, indexed), referenceOrder),
  opIdOf,
)

/** `render` with the first `count` of the reference order as pointers. */
const pointedBy = (render: Render, count: number) =>
  render({ ...logged, pointers: Arr.take(ordered, count) })

/**
 * The fewest pointers, at least `low` and at most `high`, that make the
 * brief fit, by a binary search over real renders.
 */
const fewestFitting = (render: Render, low: number, high: number): number => {
  const middle = Math.floor((low + high) / 2)
  return low >= high
    ? low
    : briefBytes(pointedBy(render, middle)) <= maxBriefBytes
      ? fewestFitting(render, low, middle)
      : fewestFitting(render, middle + 1, high)
}

/** A render over `task` that counts its calls in `calls`. */
const counted =
  (calls: Array<number>, task: string): Render =>
  (given) => {
    calls.push(1)
    return reviewOver(task)(given)
  }

describe("the budget renders once (dogfood-26 ruling 9)", () => {
  it("fits 500 patches with one render and the reference's pointers", () => {
    const task = `${"t".repeat(999)}\n`
    const render = reviewOver(task)
    expect(briefBytes(pointedBy(render, patchCount))).toBeLessThanOrEqual(
      maxBriefBytes,
    )
    expect(briefBytes(pointedBy(render, 0))).toBeGreaterThan(maxBriefBytes)
    const pointed = fewestFitting(render, 0, patchCount)
    expect(pointed).toBeGreaterThan(0)
    expect(pointed).toBeLessThan(patchCount)
    const calls: Array<number> = []
    const fitted = fittedBrief(logged, counted(calls, task))
    expect(calls).toHaveLength(1)
    expect(fitted).toEqual(Result.succeed(pointedBy(render, pointed)))
  })

  it("refuses with one render when every pointer is too large", () => {
    const task = `${"t".repeat(maxBriefBytes)}\n`
    const calls: Array<number> = []
    const fitted = fittedBrief(logged, counted(calls, task))
    expect(calls).toHaveLength(1)
    const allPointed = pointedBy(reviewOver(task), patchCount)
    expect(fitted).toEqual(Result.fail(briefBytes(allPointed)))
  })
})
