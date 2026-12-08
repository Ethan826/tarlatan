// N1 of correction 2 (correction finding F4 through the loop): over several
// polls of an unfinished line, `followOutputWith` keeps each chunk a read
// handed it as that same array in its pending line, copying none, until a
// newline completes the line. The witness needs no seam: every read hands
// the follow a fresh array, which the test overwrites after the last poll
// before the newline. A follow that kept the arrays shows the overwritten
// bytes; one that copied them into its pending line shows the bytes as
// read. Counterexample: a `followStep` that rebuilds its pending line on
// each poll by joining the earlier chunks with the new one, which prints
// the same lines and scans the same bytes as the follow it replaces.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect } from "effect"
import { TestClock } from "effect/testing"
import { TextEncoder } from "node:util"
import {
  followOutputWith,
  lastNewlineIn,
} from "../../src/program/check-follow.ts"
import type { CheckFiles } from "../../src/runtime/check-files.ts"

/** The unfinished line's writes, in order, before the newline ends it. */
const writes = ["ab", "cd", "ef"]

/** How far a poll's pause is, in milliseconds. */
const pollMillis = 200

/** The distance from a lowercase ASCII letter to its capital. */
const toCapital = 0x20

const keepsEachChunk = Effect.gen(function* () {
  const encoder = new TextEncoder()
  let content = new Uint8Array()
  const handed: Array<Uint8Array> = []
  const shown: Array<string> = []
  const files: CheckFiles = {
    makeDirectory: () => Effect.die("unused"),
    openOutput: () => Effect.die("unused"),
    readFrom: (_descriptor, position) =>
      Effect.sync(() => {
        const read = Uint8Array.from(content.subarray(position))
        handed.push(read)
        return read
      }),
    close: () => Effect.void,
    present: () => Effect.succeed(true),
  }
  const show = (line: string) =>
    Effect.sync(() => {
      shown.push(line)
    })
  const append = (text: string) => {
    content = Uint8Array.from([...content, ...encoder.encode(text)])
  }
  const finish = yield* followOutputWith(lastNewlineIn)(files, show, 3)
  for (const write of writes) {
    append(write)
    yield* TestClock.adjust(Duration.millis(pollMillis))
  }
  expect(shown).toEqual([])
  expect(handed.filter((read) => read.byteLength > 0)).toHaveLength(
    writes.length,
  )
  for (const read of handed) {
    read.forEach((byte, index) => {
      read[index] = byte - toCapital
    })
  }
  append("\n")
  yield* TestClock.adjust(Duration.millis(pollMillis))
  yield* finish
  expect(shown).toEqual(["ABCDEF"])
})

describe("--follow keeps each chunk of a growing line (N1)", () => {
  it.effect("through the loop, over several polls", () => keepsEachChunk)
})
