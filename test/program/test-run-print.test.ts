// Printing a `tl-test` run's tail and result line (A9; dogfood-10 rulings
// 7, 8 and 12; the owner's rulings R4(a) and (b); correction 3, F1 and
// F3), driven through Program's `printRun` with stand-in sinks under the
// test clock. The whole print has one 30-second deadline, after which the
// code is 74; and the verdict is read only after the tail was taken, so an
// interruption that arrives while stdout is full, before the result line,
// prints INTERRUPTED and gives exit 6. No process is started or signaled.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect, Fiber, MutableRef, Option, Result } from "effect"
import { TestClock } from "effect/testing"
import { TextDecoder } from "node:util"
import { TestOutcomes } from "../../src/domain/test-runs.ts"
import { type Printed, printRun } from "../../src/program/test-run-print.ts"
import {
  type BytesWrite,
  descriptorSink,
  type TextSink,
} from "../../src/runtime/test-stdout.ts"

/** A PASSED run with one line of output, as the run left it. */
const passedRun: Printed = {
  name: Option.some("unit"),
  tail: "ok\n",
  hint: Option.none(),
  verdict: {
    outcome: TestOutcomes.Passed,
    line: "tl-test unit: PASSED in 0.1s",
    exitCode: 0,
  },
}

/** The print's deadline in milliseconds: 30 seconds (R4(b)). */
const deadlineMillis = 30_000

/** No interruption received. */
const notInterrupted = () => MutableRef.make(Option.none<string>())

/** A sink that records each piece it took. */
const recordingSink = () => {
  const taken = MutableRef.make<ReadonlyArray<string>>([])
  const sink: TextSink = (text) =>
    Effect.sync(() => {
      MutableRef.update(taken, (before) => [...before, text])
    })
  return { sink, taken }
}

/** Decodes what a stand-in write took. */
const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** A sink that never takes anything, as a pipe whose reader never drains. */
const neverDraining: TextSink = () => Effect.never

/**
 * A write that refuses with EAGAIN until `drained` is set, then takes
 * every byte, recording the text it took.
 */
const fullUntilDrained = (drained: MutableRef.MutableRef<boolean>) => {
  const taken = MutableRef.make("")
  const write: BytesWrite = (bytes, offset) => {
    if (!MutableRef.get(drained))
      return Result.fail({ code: "EAGAIN", message: "EAGAIN: write failed" })
    MutableRef.update(
      taken,
      (before) => before + strictDecoder.decode(bytes.slice(offset)),
    )
    return Result.succeed(bytes.byteLength - offset)
  }
  return { write, taken }
}

describe("the print's one deadline (R4(b), F1 of correction 3)", () => {
  it.effect(
    "gives 74 once stdout has taken nothing for 30 seconds, and not a " +
      "moment before",
    () =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(
          printRun(neverDraining, passedRun, notInterrupted()),
        )
        yield* TestClock.adjust(deadlineMillis - 1)
        expect(fiber.pollUnsafe()).toBeUndefined()
        yield* TestClock.adjust(1)
        expect(yield* Fiber.join(fiber)).toBe(74)
      }),
  )

  it.effect(
    "bounds the tail and the result line together, not each write on its own",
    () =>
      Effect.gen(function* () {
        const slow: TextSink = () =>
          Effect.sleep(Duration.millis(deadlineMillis * 0.75))
        const fiber = yield* Effect.forkChild(
          printRun(slow, passedRun, notInterrupted()),
        )
        yield* TestClock.adjust(deadlineMillis)
        expect(yield* Fiber.join(fiber)).toBe(74)
      }),
  )

  it.effect("gives 74 when a write fails for good", () =>
    Effect.gen(function* () {
      const brokenWrite: BytesWrite = () =>
        Result.fail({ code: "EPIPE", message: "EPIPE: write failed" })
      const broken = descriptorSink(brokenWrite)
      expect(yield* printRun(broken, passedRun, notInterrupted())).toBe(74)
    }),
  )

  it.effect(
    "gives the outcome's code, the tail first and the result line last, " +
      "when stdout takes them",
    () =>
      Effect.gen(function* () {
        const recording = recordingSink()
        expect(
          yield* printRun(recording.sink, passedRun, notInterrupted()),
        ).toBe(0)
        expect(MutableRef.get(recording.taken)).toEqual([
          "| ok\n",
          "tl-test unit: PASSED in 0.1s\n",
        ])
      }),
  )
})

describe(
  "an interruption while stdout is full (rulings 7 and 8, F3 of correction " +
    "3)",
  () => {
    it.effect(
      "prints INTERRUPTED and gives 6 when the signal came while the tail " +
        "waited, before the result line",
      () =>
        Effect.gen(function* () {
          const drained = MutableRef.make(false)
          const pipe = fullUntilDrained(drained)
          const received = notInterrupted()
          const fiber = yield* Effect.forkChild(
            printRun(descriptorSink(pipe.write), passedRun, received),
          )
          yield* TestClock.adjust(100)
          expect(MutableRef.get(pipe.taken)).toBe("")
          MutableRef.set(received, Option.some("SIGTERM"))
          MutableRef.set(drained, true)
          yield* TestClock.adjust(100)
          expect(yield* Fiber.join(fiber)).toBe(6)
          expect(MutableRef.get(pipe.taken)).toBe(
            "| ok\ntl-test unit: INTERRUPTED (signal SIGTERM)\n",
          )
        }),
    )

    it.effect(
      "keeps the run's verdict when the signal comes only after the result " +
        "line was printed",
      () =>
        Effect.gen(function* () {
          const recording = recordingSink()
          const received = notInterrupted()
          const code = yield* printRun(recording.sink, passedRun, received)
          MutableRef.set(received, Option.some("SIGTERM"))
          expect(code).toBe(0)
          expect(MutableRef.get(recording.taken)).toEqual([
            "| ok\n",
            "tl-test unit: PASSED in 0.1s\n",
          ])
        }),
    )
  },
)
