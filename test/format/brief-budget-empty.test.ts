// An empty patch at the budget's boundary (correction F7): a brief shows
// nothing for an empty patch, so the budget counts no bytes for it. A
// review brief with one inline patch and one empty patch whose real size is
// exactly `maxBriefBytes` keeps its patch inline; one byte more points that
// patch. Counterexample: an estimate that counts a fenced block for the
// empty patch and points a patch in a brief that fits.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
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
import { inlineBlock, pointerLine } from "../../src/format/brief-patch.ts"
import type { ReviewChanges } from "../../src/format/brief-changes.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

const reviewed = Revision.make("9".repeat(40))

/** Change `name`, logged by the owner on `g.txt`. */
const change = (name: string) =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(name),
    by: ChangeAuthors.Owner,
    note: `Edit ${name}.`,
    from: reviewed,
    to: tree,
    paths: [{ path: "g.txt", status: PathChangeStatuses.Modified }],
    patchFile: `/state/s-1.${name}.change.patch`,
    patchDigest: hash,
  })

/**
 * A patch of 50 lines, 350 bytes: its fenced block is far larger than its
 * pointer line, so pointing it saves bytes (correction R4(1)).
 */
const patchA = new TextEncoder().encode("+hello\n".repeat(50))

/** One change with a patch worth pointing, then one with an empty patch. */
const logged: ReviewChanges = {
  changes: [
    { change: change("op-a"), patch: patchA },
    { change: change("op-e"), patch: new Uint8Array() },
  ],
  utf8: strictUtf8,
  inTree: [OpId.make("op-a"), OpId.make("op-e")],
  inStart: [],
}

/** The review brief over `task` for `given`. */
const reviewOver = (task: string) => (given: ReviewChanges) =>
  reviewBrief({ ...reviewInput, task, loggedChanges: given })

/** The task that makes the brief with every patch inline `extra` bytes over. */
const taskOver = (extra: number) => {
  const base = briefBytes(reviewOver("Task.\n")(logged))
  return `${"t".repeat(maxBriefBytes - base + extra)}Task.\n`
}

describe("an empty patch at the budget's boundary (correction F7)", () => {
  it("counts an empty text as zero bytes", () => {
    expect(briefBytes("")).toBe(0)
  })

  it("accepts a brief without candidates at exactly the byte limit", () => {
    const empty = { changes: [], utf8: strictUtf8, inTree: [], inStart: [] }
    const brief = "t".repeat(maxBriefBytes)
    expect(briefBytes(brief)).toBe(maxBriefBytes)
    expect(fittedBrief(empty, () => brief)).toEqual(Result.succeed(brief))
  })

  it("has no inline block", () => {
    expect(inlineBlock(new Uint8Array(), strictUtf8)).toEqual(Option.none())
  })

  it("keeps the patch inline in a brief of exactly the limit", () => {
    const render = reviewOver(taskOver(0))
    const inline = render(logged)
    expect(briefBytes(inline)).toBe(maxBriefBytes)
    expect(fittedBrief(logged, render)).toEqual(Result.succeed(inline))
  })

  it("saves bytes by pointing the patch", () => {
    const pointer = briefBytes(pointerLine(change("op-a")))
    const block = Option.map(inlineBlock(patchA, strictUtf8), briefBytes)
    expect(Option.exists(block, (inline) => inline > pointer)).toBe(true)
  })

  it("points the patch in a brief one byte over the limit", () => {
    const render = reviewOver(taskOver(1))
    expect(briefBytes(render(logged))).toBe(maxBriefBytes + 1)
    const pointed = render({ ...logged, pointers: [OpId.make("op-a")] })
    expect(briefBytes(pointed)).toBeLessThanOrEqual(maxBriefBytes)
    expect(fittedBrief(logged, render)).toEqual(Result.succeed(pointed))
  })
})
