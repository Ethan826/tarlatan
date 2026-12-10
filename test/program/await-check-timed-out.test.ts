// `tl await <opId>` on a check whose command timed out (dogfood-35 ruling
// 4): both paths that return an end give `{_tag: "CheckEnded", opId,
// outcome}` with the read outcome `NotRun(TimedOut)` and no entries: a
// round that finds `CheckEnded` in the log, and the reread after the
// launcher and the holder's group are gone. A check that ended `Failed`
// with no timeout still returns `Failed` (regression guard). An `await
// --timeout` that expires while the check runs, a `TimedOut` entry already
// recorded, is `AwaitTimedOut` as before (regression guard). New behavior
// for the first two, failing on the base, which returns `Failed`.
// Counterexamples: the recorded outcome on either path; entries added.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber, Option, Result, Schema } from "effect"
import { TestClock } from "effect/testing"
import { awaitPollMillis } from "../../src/domain/await.ts"
import { Failed } from "../../src/domain/check-endings.ts"
import { CheckEndRead } from "../../src/domain/check-read-outcome.ts"
import { OpId } from "../../src/domain/ids.ts"
import { AwaitedResult } from "../../src/program/await-reads.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import {
  endedWith,
  entryOf,
  one,
  timedOut,
  timedOutRead,
  zero,
} from "../features/check-timed-out-fixtures.ts"
import {
  alive,
  awaitedExit,
  callsOf,
  fakeReads,
  gone,
  launcherOf,
  logged,
  startedAwait,
} from "./await-fixtures.ts"

/** The awaited check's events before its end: entry 0, then `last`. */
const runningWith = (last: typeof zero | typeof timedOut) => [
  opened(),
  intendedOn("ck-1", treeA),
  launcherOf("ck-1"),
  entryOf("ck-1", 0, zero),
  entryOf("ck-1", 1, last),
]

/** The log once the check whose command timed out ended `Failed`. */
const endedLog = logged(
  ...runningWith(timedOut),
  endedWith("ck-1", new Failed()),
)

/** The end `await` gives for the timed-out check. */
const timedOutEnd = new CheckEndRead({
  opId: OpId.make("ck-1"),
  outcome: timedOutRead,
})

/** The end as `await` prints it, before JSON. */
const encodeAwaited = Schema.encodeUnknownResult(AwaitedResult)

describe("await on a check that timed out (dogfood-35 ruling 4)", () => {
  it.effect("returns NotRun(TimedOut) from a round that finds the end", () =>
    Effect.gen(function* () {
      const fake = fakeReads([endedLog])
      const exit = yield* awaitedExit(fake, Option.some("ck-1"))
      expect(exit).toEqual(Exit.succeed(timedOutEnd))
      expect(callsOf(fake, "ps")).toBe(0)
      const value = Exit.isSuccess(exit) ? exit.value : undefined
      expect(encodeAwaited(value)).toEqual(
        Result.succeed({
          _tag: "CheckEnded",
          opId: "ck-1",
          outcome: { _tag: "NotRun", reason: "TimedOut" },
        }),
      )
    }),
  )

  it.effect("returns NotRun(TimedOut) from the reread once gone", () =>
    Effect.gen(function* () {
      const running = logged(...runningWith(timedOut))
      const fake = fakeReads([running, running, endedLog], [gone])
      const exit = yield* awaitedExit(fake, Option.some("ck-1"))
      expect(exit).toEqual(Exit.succeed(timedOutEnd))
      expect(callsOf(fake, "ps")).toBe(1)
    }),
  )

  it.effect("returns Failed for a check with no timeout", () =>
    Effect.gen(function* () {
      const failing = logged(
        ...runningWith(one),
        endedWith("ck-1", new Failed()),
      )
      const exit = yield* awaitedExit(fakeReads([failing]), Option.some("ck-1"))
      expect(exit).toEqual(
        Exit.succeed(
          new CheckEndRead({ opId: OpId.make("ck-1"), outcome: new Failed() }),
        ),
      )
    }),
  )

  it.effect("times out the wait while the check still runs", () =>
    Effect.gen(function* () {
      const running = logged(...runningWith(timedOut))
      const fake = fakeReads([running], [alive()])
      const fiber = yield* startedAwait(
        fake,
        Option.some("ck-1"),
        Option.some(3),
      )
      yield* TestClock.adjust(awaitPollMillis)
      yield* TestClock.adjust(awaitPollMillis)
      const exit = yield* Fiber.await(fiber)
      expect(Option.getOrUndefined(Exit.findErrorOption(exit))).toMatchObject({
        _tag: "AwaitTimedOut",
        opId: "ck-1",
        timeoutSeconds: 3,
      })
    }),
  )
})
