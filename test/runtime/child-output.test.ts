// Reading a child to its end (dogfood-15, owner rulings 1 and 3), over a
// fake child that plays its events once the last handler, `close`'s, is
// attached: the run resolves once, on whichever of `error` and `close`
// comes first; a bound keeps a prefix of each pipe but counts every byte;
// a start that throws is a start failure, not a defect.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Buffer } from "node:buffer"
import {
  ChildNotStarted,
  type DrainableChild,
  drainChild,
  endingOf,
  overflowed,
} from "../../src/runtime/child-output.ts"
import { type Played, scriptedChild } from "./scripted-child.ts"

/** `drainChild` over a fake child that plays `events`. */
const drained = (keep: Option.Option<number>, events: ReadonlyArray<Played>) =>
  drainChild(() => scriptedChild(events), keep)

/** A start that throws a RangeError, as a bad argument to `spawn` would. */
const throwingStart = (): DrainableChild => {
  "".repeat(-1)
  return scriptedChild([])
}

const errorFirst = Effect.gen(function* () {
  const failure = yield* Effect.flip(
    drained(Option.none(), [
      ["error", { message: "spawn git ENOENT" }],
      ["close", -2, null],
    ]),
  )
  expect(failure).toEqual(new ChildNotStarted({ reason: "spawn git ENOENT" }))
})

const closeFirst = Effect.gen(function* () {
  const child = yield* drained(Option.none(), [
    ["close", 3, null],
    ["error", { message: "late" }],
  ])
  expect(child.code).toEqual(Option.some(3))
  expect(endingOf(child)).toBe("exited with code 3")
})

const everyByte = Effect.gen(function* () {
  const child = yield* drained(Option.none(), [
    ["stdout", Uint8Array.from([1, 2])],
    ["stderr", Uint8Array.from([9])],
    ["stdout", Uint8Array.from([3])],
    ["close", 0, null],
  ])
  expect(Array.from(child.stdout.kept)).toEqual([1, 2, 3])
  expect(Array.from(child.stderr.kept)).toEqual([9])
  expect(overflowed(child)).toBe(false)
})

const boundedPrefix = Effect.gen(function* () {
  const child = yield* drained(Option.some(4), [
    ["stdout", Uint8Array.from([1, 2, 3])],
    ["stdout", Uint8Array.from([4, 5, 6])],
    ["stdout", Uint8Array.from([7])],
    ["stderr", Uint8Array.from([8, 9])],
    ["close", 5, null],
  ])
  expect(Array.from(child.stdout.kept)).toEqual([1, 2, 3, 4])
  expect(child.stdout.received).toBe(7)
  expect(Array.from(child.stderr.kept)).toEqual([8, 9])
  expect(overflowed(child)).toBe(true)
  expect(child.code).toEqual(Option.some(5))
})

/** The byte every place of the large chunk holds when delivered. */
const deliveredByte = 7

/** The size of the large chunk, far past the bound of 4. */
const largeChunkBytes = 65_536

/**
 * A child that delivers one large `Buffer` chunk on stdout, as `spawn`
 * does under Bun 1.3.6, then overwrites that chunk before `close`, as a
 * reused buffer would be: a kept part that is a view on the chunk, as
 * `subarray` and `Buffer`'s `slice` both give, rather than a copy, would
 * read the overwritten bytes.
 */
const overwritingChild = (): DrainableChild => {
  const chunk = Buffer.alloc(largeChunkBytes, deliveredByte)
  const stdoutListeners: Array<(chunk: Uint8Array) => void> = []
  return {
    stdout: {
      on: (_event, listener) => {
        stdoutListeners.push(listener)
      },
    },
    stderr: { on: () => undefined },
    on: (
      event: "error" | "close",
      listener: (...values: ReadonlyArray<never>) => void,
    ) => {
      if (event !== "close") return
      for (const deliver of stdoutListeners) deliver(chunk)
      chunk.fill(0)
      Reflect.apply(listener, undefined, [5, null])
    },
  }
}

const boundedCopy = Effect.gen(function* () {
  const child = yield* drainChild(overwritingChild, Option.some(4))
  expect(Array.from(child.stdout.kept)).toEqual([7, 7, 7, 7])
  expect(child.stdout.received).toBe(largeChunkBytes)
})

const signalReported = Effect.gen(function* () {
  const child = yield* drained(Option.none(), [["close", null, "SIGTERM"]])
  expect(child.signal).toEqual(Option.some("SIGTERM"))
  expect(endingOf(child)).toBe("was ended by SIGTERM")
})

const throwingStartFails = Effect.gen(function* () {
  const failure = yield* Effect.flip(drainChild(throwingStart, Option.none()))
  expect(failure).toBeInstanceOf(ChildNotStarted)
  expect(failure.reason).not.toBe("unknown error")
})

describe("drainChild", () => {
  it.effect(
    "fails once with the start failure when error comes before close",
    () => errorFirst,
  )
  it.effect(
    "succeeds once with the exit when close comes before error",
    () => closeFirst,
  )
  it.effect(
    "keeps every byte of both pipes, in order, without a bound",
    () => everyByte,
  )
  it.effect(
    "keeps the first bytes up to the bound and counts the rest, on each pipe",
    () => boundedPrefix,
  )
  it.effect(
    "copies the part of a chunk that crosses the bound rather than holding " +
      "the whole chunk",
    () => boundedCopy,
  )
  it.effect("reports a signal from another process", () => signalReported)
  it.effect(
    "fails with the start failure when the start throws",
    () => throwingStartFails,
  )
})
