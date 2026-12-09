// Dogfood-32 ruling 3, the hint in `tl-test`'s print, driven through
// Program's `printRun` with stand-in sinks under the test clock: the hint
// is written after the tail and before the result line, which stays last;
// it falls within the print's one deadline (a stdout that takes nothing
// still gives 74 after 30 seconds); and a signal that comes while stdout
// is full, before the result line, still prints INTERRUPTED after it.
// Counterexample: the hint after the result line.
//
// New behavior, no base stub: at the base `Printed` has no hint, so the
// first case fails at the pieces taken.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, MutableRef, Option, Result } from "effect"
import { TestClock } from "effect/testing"
import { TextDecoder } from "node:util"
import { TestOutcomes } from "../../src/domain/test-runs.ts"
import { type Printed, printRun } from "../../src/program/test-run-print.ts"
import {
  type BytesWrite,
  descriptorSink,
  type TextSink,
} from "../../src/runtime/test-stdout.ts"

const hint =
  "tl-test unit: a file must be a path in the worktree matching " +
  "one of: t/*.sh"

const result = "tl-test unit: REFUSED: no-pattern-match: x.sh"

/** A refused run with its hint, as the run left it. */
const refusedRun: Printed = {
  name: Option.some("unit"),
  tail: "",
  hint: Option.some(hint),
  verdict: { outcome: TestOutcomes.Refused, line: result, exitCode: 4 },
}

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
      return Result.fail({ code: "EAGAIN", message: "EAGAIN" })
    MutableRef.update(
      taken,
      (before) => before + strictDecoder.decode(bytes.slice(offset)),
    )
    return Result.succeed(bytes.byteLength - offset)
  }
  return { write, taken }
}

describe("the hint in tl-test's print (ruling 3)", () => {
  it.effect("comes before the result line, which is last", () =>
    Effect.gen(function* () {
      const recording = recordingSink()
      expect(
        yield* printRun(recording.sink, refusedRun, notInterrupted()),
      ).toBe(4)
      expect(MutableRef.get(recording.taken).join("")).toBe(
        `${hint}\n${result}\n`,
      )
      expect(MutableRef.get(recording.taken).at(-1)).toBe(`${result}\n`)
    }),
  )

  it.effect("falls within the print's one deadline", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(
        printRun(neverDraining, refusedRun, notInterrupted()),
      )
      yield* TestClock.adjust(30_000)
      expect(yield* Fiber.join(fiber)).toBe(74)
    }),
  )

  it.effect("is followed by INTERRUPTED when a signal came first", () =>
    Effect.gen(function* () {
      const drained = MutableRef.make(false)
      const pipe = fullUntilDrained(drained)
      const received = notInterrupted()
      const fiber = yield* Effect.forkChild(
        printRun(descriptorSink(pipe.write), refusedRun, received),
      )
      yield* TestClock.adjust(100)
      MutableRef.set(received, Option.some("SIGTERM"))
      MutableRef.set(drained, true)
      yield* TestClock.adjust(100)
      expect(yield* Fiber.join(fiber)).toBe(6)
      expect(MutableRef.get(pipe.taken)).toBe(
        `${hint}\ntl-test unit: INTERRUPTED (signal SIGTERM)\n`,
      )
    }),
  )
})
