// `--follow` when the entry ends while a batch is being shown (correction
// F3 of review mxe4ebka-qkut4m): one poll reads three complete lines and is
// still showing the first when the finish begins. The finish waits for the
// batch, so every line reaches `show` once, in order. Counterexample: the
// poll interrupted mid-batch and the finish resuming after the batch, so
// its last two lines are never shown.
import { describe, expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { TextEncoder } from "node:util"
import { followOutput } from "../../src/program/check-follow.ts"
import type { CheckFiles } from "../../src/runtime/check-files.ts"

/** The output's bytes: three complete lines. */
const output = new TextEncoder().encode("first\nsecond\nthird\n")

/** The bytes of {@link output} from `position` on. */
const outputFrom = (_descriptor: number, position: number) =>
  Effect.sync(() => output.subarray(position))

/** Files whose output holds {@link output}, read from any position. */
const files: CheckFiles = {
  makeDirectory: () => Effect.void,
  openOutput: () => Effect.succeed(3),
  readFrom: outputFrom,
  close: () => Effect.void,
  present: () => Effect.succeed(false),
}

/** The lines shown, and the latch the first line waits on. */
interface Shown {
  readonly lines: Array<string>
  readonly latch: Deferred.Deferred<boolean>
}

/** Records `line` and, on the first line, waits until the latch opens. */
const showLine = (shown: Shown, line: string) =>
  Effect.andThen(recorded(shown, line), held(shown, line))

/** Records `line` among the lines shown. */
const recorded = (shown: Shown, line: string) =>
  Effect.sync(() => shown.lines.push(line))

/** On the first line, the wait for the latch; on any other, nothing. */
const held = (shown: Shown, line: string) =>
  line === "first" ? Deferred.await(shown.latch) : Effect.void

describe("--follow at an entry's end mid-batch (correction F3)", () => {
  it.effect("shows the rest of the batch before it finishes", () =>
    Effect.gen(function* () {
      const latch = yield* Deferred.make<boolean>()
      const shown: Shown = { lines: [], latch }
      const show = (line: string) => showLine(shown, line)
      const finish = yield* followOutput(files, show, 3)
      yield* TestClock.adjust(0)
      expect(shown.lines).toEqual(["first"])
      const finishing = yield* Effect.forkChild(finish)
      yield* TestClock.adjust(0)
      yield* Deferred.succeed(latch, true)
      yield* Fiber.join(finishing)
      expect(shown.lines).toEqual(["first", "second", "third"])
    }),
  )
})
