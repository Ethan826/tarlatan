// "Checks on this tree" counts as fixed text in the brief's byte budget
// (dogfood-27 ruling 5): a brief past the limit with a large section is
// rescued by turning patches into pointers, and one whose section alone
// passes the limit fails with its size even with every patch a pointer, for
// Program's `BriefTooLarge`. Counterexample: a section left out of the size
// the budget measures.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result } from "effect"
import { TextEncoder } from "node:util"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { Exited } from "../../src/domain/check-endings.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { briefBytes, fittedBrief } from "../../src/format/brief-budget.ts"
import type { ReviewChanges } from "../../src/format/brief-changes.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { entryOf, standing, withOutput } from "./brief-checks-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

/** Change `k`, logged by the owner on `greeting.txt`. */
const change = (k: number) =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(`op-c${String(k)}`),
    by: ChangeAuthors.Owner,
    note: `Hand edit ${String(k)}.`,
    from: Revision.make("9".repeat(40)),
    to: tree,
    paths: [{ path: "greeting.txt", status: PathChangeStatuses.Modified }],
    patchFile: `/state/s-1.op-c${String(k)}.change.patch`,
    patchDigest: hash,
  })

/** One line of a patch: 81 bytes, newline included. */
const patchLine = `+${"x".repeat(79)}\n`

/** A patch of 400 such lines. */
const patch = new TextEncoder().encode(patchLine.repeat(400))

/** Two changes with near-cap patches. */
const logged: ReviewChanges = {
  changes: [
    { change: change(1), patch },
    { change: change(2), patch },
  ],
  utf8: strictUtf8,
  inTree: [],
  inStart: [],
}

/** Entry `index`, exiting 0, with an output of 8,000 bytes. */
const largeEntry = (index: number) =>
  withOutput(
    entryOf(index, `c${String(index)}`, ["true"], new Exited({ code: 0 })),
    "y".repeat(8_000),
  )

/** The review brief with `count` large check entries, for `changes`. */
const renderWith = (count: number) => (changes: ReviewChanges) => {
  const checks = standing(Arr.makeBy(count, largeEntry))
  return reviewBrief({ ...reviewInput, loggedChanges: changes, checks })
}

describe("Checks on this tree in the byte budget (dogfood-27 ruling 5)", () => {
  it("is rescued by turning patches into pointers", () => {
    const render = renderWith(9)
    expect(briefBytes(render(logged))).toBeGreaterThan(maxBriefBytes)
    const result = fittedBrief(logged, render)
    expect(Result.isSuccess(result)).toBe(true)
    const brief = Result.getOrElse(result, () => "")
    expect(briefBytes(brief)).toBeLessThanOrEqual(maxBriefBytes)
    expect(brief).toContain("## Checks on this tree")
    expect(brief).toContain("Patch in the session record:")
  })

  it("fails with its size when even every pointer does not fit", () => {
    const render = renderWith(17)
    const failure = Result.getFailure(fittedBrief(logged, render))
    expect(Option.exists(failure, (bytes) => bytes > maxBriefBytes)).toBe(true)
  })
})
