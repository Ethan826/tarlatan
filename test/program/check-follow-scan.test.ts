// C3 of dogfood-27 (third gate F2 of dogfood-26): `tl check --follow` over
// an output whose unfinished line grows in several writes scans each byte
// once, when it arrives, and shows each completed line once. The scan work
// is counted apart from the descriptor's reads: the bytes handed to the
// newline scan add up to the output's length, over at least five reads.
// Counterexample: a rescan or a copy from the line's start on every poll,
// which hands the scan the partial line again each time.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect } from "effect"
import { TestClock } from "effect/testing"
import { TextEncoder } from "node:util"
import {
  followOutputWith,
  lastNewlineIn,
  type NewlineScan,
} from "../../src/program/check-follow.ts"
import type { CheckFiles } from "../../src/runtime/check-files.ts"

/** The output's writes, in order: one line grows over three of them. */
const writes = ["ab", "cd", "e\nf", "gh\n", "ij"]

/** How far a poll's pause is, in milliseconds. */
const pollMillis = 200

const scansEachByteOnce = Effect.gen(function* () {
  const encoder = new TextEncoder()
  let content = new Uint8Array()
  let scanned = 0
  let reads = 0
  const shown: Array<string> = []
  const files: CheckFiles = {
    makeDirectory: () => Effect.die("unused"),
    openOutput: () => Effect.die("unused"),
    readFrom: (_descriptor, position) =>
      Effect.sync(() => {
        reads += 1
        return content.subarray(position)
      }),
    close: () => Effect.void,
    present: () => Effect.succeed(true),
  }
  const counting: NewlineScan = (arrived) => {
    scanned += arrived.byteLength
    return lastNewlineIn(arrived)
  }
  const show = (line: string) =>
    Effect.sync(() => {
      shown.push(line)
    })
  const finish = yield* followOutputWith(counting)(files, show, 3)
  for (const write of writes) {
    content = Uint8Array.from([...content, ...encoder.encode(write)])
    yield* TestClock.adjust(Duration.millis(pollMillis))
  }
  yield* finish
  expect(shown).toEqual(["abcde", "fgh", "ij"])
  expect(scanned).toBe(content.byteLength)
  expect(reads).toBeGreaterThanOrEqual(writes.length)
})

describe("--follow scans each byte once (C3 of dogfood-27)", () => {
  it.effect("over a line growing in several writes", () => scansEachByteOnce)
})
