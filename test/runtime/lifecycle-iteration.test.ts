import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, MutableRef } from "effect"
import { TestClock } from "effect/testing"
import {
  CommandExited,
  CommandStarted,
  RunEnded,
} from "../../src/domain/test-holder.ts"
import {
  HolderExited,
  InterruptReceived,
} from "../../src/runtime/test-events.ts"
import { allDelivered, arrive, started } from "./test-lifecycle-fixtures.ts"

describe("run supervision rounds (dogfood-49b1)", () => {
  it.effect(
    "keeps the run, grace and holder-exit waits through repeated events",
    () =>
      Effect.gen(function* () {
        const run = yield* started(allDelivered)
        yield* arrive(run.events, new CommandStarted({ pid: 1 }))
        yield* TestClock.adjust(200)
        yield* arrive(run.events, new CommandStarted({ pid: 2 }))
        yield* TestClock.adjust(200)
        yield* arrive(run.events, new CommandStarted({ pid: 3 }))
        yield* TestClock.adjust(200)
        expect(MutableRef.get(run.sent)).toEqual([])
        yield* arrive(run.events, new CommandExited({ code: 0 }))
        yield* arrive(run.events, new CommandStarted({ pid: 4 }))
        yield* TestClock.adjust(100)
        yield* arrive(run.events, new InterruptReceived({ signal: "SIGINT" }))
        yield* arrive(run.events, new InterruptReceived({ signal: "SIGHUP" }))
        yield* TestClock.adjust(4999)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 600 },
          { signal: "SIGTERM", at: 700 },
        ])
        yield* TestClock.adjust(1)
        expect(MutableRef.get(run.sent)).toEqual([
          { signal: "SIGTERM", at: 600 },
          { signal: "SIGTERM", at: 700 },
          { signal: "SIGKILL", at: 5700 },
        ])
        yield* arrive(run.events, new CommandStarted({ pid: 5 }))
        yield* TestClock.adjust(500)
        yield* arrive(run.events, new CommandExited({ code: 1 }))
        yield* TestClock.adjust(500)
        yield* arrive(run.events, new CommandStarted({ pid: 6 }))
        expect(fiberPending(run.fiber)).toBe(true)
        yield* arrive(run.events, new HolderExited())
        expect(yield* Fiber.join(run.fiber)).toEqual(
          new RunEnded({
            end: new CommandExited({ code: 0 }),
            limitSignalFirst: false,
            elapsedMillis: 600,
          }),
        )
      }),
  )
})

const fiberPending = <A, E>(fiber: Fiber.Fiber<A, E>) =>
  fiber.pollUnsafe() === undefined
