// The marker scan judges each line in constant amortized time (F2 of review
// mxeyxbs6-gide3w): the hidden ranges markdown-it reports are walked once,
// in order, beside the lines, so a handoff of many short fenced blocks costs
// linear work. The reads of each range's bounds are counted. Counterexample:
// every range compared against every line, which reads the bounds of each
// range once per line.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  hiddenLines,
  incompleteReason,
  type LineRange,
} from "../../src/format/review-incomplete.ts"

/** How many fenced blocks the long cases hold. */
const blocks = 2_000

/** A counter of the reads of a range's bounds. */
interface Reads {
  count: number
}

/** `range`, counting into `reads` each read of its first or end line. */
const counted = (range: LineRange, reads: Reads): LineRange =>
  new Proxy(range, {
    get: (target, key, receiver): unknown => {
      if (key === "0" || key === "1") reads.count += 1
      return Reflect.get(target, key, receiver)
    },
  })

/** Block `k` covers lines 3k and 3k+1; line 3k+2 is uncovered. */
const blockRange = (k: number): LineRange => [3 * k, 3 * k + 2]

/** The flags {@link blockRange}'s ranges give over their lines. */
const blockFlags = Array.from({ length: 3 * blocks }, (_, line) => line % 3 < 2)

describe("the marker scan's line walk (F2)", () => {
  it("reads each range's bounds a bounded number of times", () => {
    const reads: Reads = { count: 0 }
    const ranges = Array.from({ length: blocks }, (_, k) =>
      counted(blockRange(k), reads),
    )
    expect(hiddenLines(ranges, 3 * blocks)).toEqual(blockFlags)
    // The quadratic form reads at least 2 bounds per range for each of the
    // 2,000 uncovered lines: 8,000,000 reads. A sort and one pass read far
    // fewer than 64 per range.
    expect(reads.count).toBeLessThan(64 * blocks)
  })

  it("takes ranges in any order, nested and overlapping", () => {
    const ranges: ReadonlyArray<LineRange> = [
      [6, 9],
      [1, 5],
      [2, 3],
      [4, 7],
    ]
    expect(hiddenLines(ranges, 10)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
    ])
  })

  it("flags no line past the line count, and none with no range", () => {
    expect(hiddenLines([[1, 9]], 3)).toEqual([false, true, true])
    expect(hiddenLines([], 2)).toEqual([false, false])
  })

  it("reads the marker after many short fenced blocks", () => {
    const fenced = Array.from(
      { length: blocks },
      (_, k) => `\`\`\`\nReview incomplete: example ${String(k)}\n\`\`\`\n`,
    )
    const text = [...fenced, "Review incomplete: stopped"].join("\n")
    expect(incompleteReason(text)).toEqual(Option.some("stopped"))
    expect(incompleteReason(fenced.join("\n"))).toEqual(Option.none())
  })
})
