import { expect, it } from "@effect/vitest"
import { Clock, Effect, Fiber, Result } from "effect"
import { TestClock } from "effect/testing"
import { writeThrough } from "../../src/runtime/test-stdout.ts"

it.effect("writes the first byte while building the effect", () =>
  Effect.gen(function* () {
    const offsets: Array<number> = []
    const taken: Array<number> = []
    const effect = writeThrough((bytes, offset) => {
      offsets.push(offset)
      taken.push(...bytes.subarray(offset, offset + 1))
      return Result.succeed(1)
    }, "abc")
    expect(offsets).toEqual([0])
    yield* effect
    expect(offsets).toEqual([0, 1, 2])
    expect(taken).toEqual([97, 98, 99])
    yield* effect
    expect(offsets).toEqual([0, 1, 2, 1, 2])
  }),
)

it.effect("prepares the retry before the busy pause and resumes after it", () =>
  Effect.gen(function* () {
    const clock = yield* Clock.clockWith(Effect.succeed)
    const trace: Array<readonly [number, number]> = []
    const effect = writeThrough((_bytes, offset) => {
      trace.push([offset, clock.currentTimeMillisUnsafe()])
      return Result.succeed(trace.length === 1 ? 0 : 1)
    }, "abc")
    expect(trace).toEqual([[0, 0]])
    const fiber = yield* Effect.forkChild(effect)
    yield* TestClock.adjust(0)
    expect(trace).toEqual([
      [0, 0],
      [0, 0],
    ])
    yield* TestClock.adjust(9)
    expect(fiber.pollUnsafe()).toBeUndefined()
    expect(trace).toEqual([
      [0, 0],
      [0, 0],
    ])
    yield* TestClock.adjust(1)
    yield* Fiber.join(fiber)
    expect(trace).toEqual([
      [0, 0],
      [0, 0],
      [1, 10],
      [2, 10],
    ])
  }),
)
