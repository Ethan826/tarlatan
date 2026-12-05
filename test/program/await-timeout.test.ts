// `tl await`'s bounds (dogfood-21 owner ruling 7; design claim A5), driven
// by `TestClock`: with `--timeout 3` and no launcher start (no launcher
// record, or one without a start) it waits with no listing and times out
// at 3 seconds, not at 2.9, unless the end comes first; five failed
// listings in a row end it with the fifth's reason, and a success between
// resets the count; a timeout reports what the last listing showed of the
// launcher; and the timeout counts from the loop's start, not from zero
// or from `await`'s start.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  finished,
  intended,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import {
  alive,
  callsOf,
  type FakeReads,
  fakeReads,
  launcherOf,
  launcherPid,
  listed,
  logged,
  psFails,
  startedAwait,
} from "./await-fixtures.ts"

const unlaunched = [opened(), intended(1)]
const launched = [...unlaunched, launcherOf("op-1")]
const op = Option.some("op-1")
const threeSeconds = Option.some(3)

/**
 * The two ways an operation has no launcher start (finding F3 of the
 * correction): no `LauncherRecorded`, and one without `startedAt`.
 */
const noStart: Array<[string, ReadonlyArray<ProjectEvent>]> = [
  ["no LauncherRecorded", unlaunched],
  [
    "a LauncherRecorded without startedAt",
    [...unlaunched, launcherOf("op-1", launcherPid, Option.none())],
  ],
]

/** The failure a finished fiber holds, for a partial match. */
const failureOf = <A, E>(fiber: Fiber.Fiber<A, E>) =>
  Option.getOrUndefined(
    Option.flatMap(Option.fromNullishOr(fiber.pollUnsafe()), (exit) =>
      Exit.findErrorOption(exit),
    ),
  )

describe.each(noStart)("await --timeout with %s (A5)", (_name, before) => {
  const ended = [...before, finished(1, new Success()), reported(1)]

  it.effect("times out at 3 s, not 2.9, with no listing taken", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...before)])
      const fiber = yield* startedAwait(fake, op, threeSeconds)
      yield* TestClock.adjust(2_900)
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust(100)
      expect(failureOf(fiber)).toMatchObject({
        _tag: "AwaitTimedOut",
        opId: "op-1",
        timeoutSeconds: 3,
        launcher: { _tag: "LauncherUnchecked" },
      })
      expect(callsOf(fake, "ps")).toBe(0)
    }),
  )

  it.effect("prints an end that appears at 2 s, with no listing taken", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...before)])
      const fiber = yield* startedAwait(fake, op, threeSeconds)
      fake.log.splice(0, fake.log.length, logged(...ended))
      yield* TestClock.adjust(2_000)
      const result = yield* Fiber.join(fiber)
      expect(result).toMatchObject({ _tag: "AttemptRecorded", opId: "op-1" })
      expect(callsOf(fake, "ps")).toBe(0)
    }),
  )

  it.effect("prints an end read in the round that reaches the deadline", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...before)])
      const fiber = yield* startedAwait(fake, op, threeSeconds)
      yield* TestClock.adjust(2_000)
      fake.log.splice(0, fake.log.length, logged(...ended))
      yield* TestClock.adjust(1_000)
      const result = yield* Fiber.join(fiber)
      expect(result).toMatchObject({ _tag: "AttemptRecorded" })
    }),
  )
})

/**
 * `fake` with its first log read (the selection's) taking `millis` of
 * clock time, so the loop starts later than `await` did.
 */
const slowSelection = (fake: FakeReads, millis: number): FakeReads => {
  const pending = { first: true }
  const readEvents = Effect.suspend(() => {
    const wait = pending.first
    pending.first = false
    return wait
      ? Effect.andThen(Effect.sleep(millis), fake.reads.readEvents)
      : fake.reads.readEvents
  })
  return { ...fake, reads: { ...fake.reads, readEvents } }
}

describe("the deadline (A5; correction finding F3)", () => {
  it.effect("counts the timeout from the loop's start, at a nonzero time", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(10_000)
      const fake = slowSelection(fakeReads([logged(...unlaunched)]), 5_000)
      const fiber = yield* startedAwait(fake, op, threeSeconds)
      yield* TestClock.adjust(5_000)
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust(2_900)
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust(100)
      expect(failureOf(fiber)).toMatchObject({
        _tag: "AwaitTimedOut",
        launcher: { _tag: "LauncherUnchecked" },
      })
    }),
  )
})

describe("failed listings (A5)", () => {
  it.effect("ends after five in a row with the fifth's reason", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [logged(...launched)],
        [
          psFails("first"),
          psFails("second"),
          listed("not a listing\n"),
          psFails("fourth"),
          psFails("fifth"),
        ],
      )
      const fiber = yield* startedAwait(fake, op)
      yield* TestClock.adjust(6_000)
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust(2_000)
      expect(failureOf(fiber)).toMatchObject({
        _tag: "AwaitLivenessUnavailable",
        reason: "fifth",
      })
      expect(callsOf(fake, "ps")).toBe(5)
    }),
  )

  it.effect("does not end on four, a success, then four more", () =>
    Effect.gen(function* () {
      const four = [psFails("a"), psFails("b"), psFails("c"), psFails("d")]
      const fake = fakeReads(
        [logged(...launched)],
        [...four, alive(), ...four, alive()],
      )
      const fiber = yield* startedAwait(fake, op)
      yield* TestClock.adjust(18_000)
      expect(callsOf(fake, "ps")).toBe(10)
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* Fiber.interrupt(fiber)
    }),
  )
})

describe("a timeout with the launcher checked (A5)", () => {
  it.effect("reports LauncherAlive at 3 s", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...launched)], [alive()])
      const fiber = yield* startedAwait(fake, op, threeSeconds)
      yield* TestClock.adjust(2_900)
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust(100)
      expect(failureOf(fiber)).toMatchObject({
        _tag: "AwaitTimedOut",
        launcher: { _tag: "LauncherAlive" },
      })
    }),
  )

  it.effect("reports LivenessUnknown when the last listing failed", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [logged(...launched)],
        [alive(), alive(), psFails("late")],
      )
      const fiber = yield* startedAwait(fake, op, threeSeconds)
      yield* TestClock.adjust(3_000)
      expect(failureOf(fiber)).toMatchObject({
        _tag: "AwaitTimedOut",
        launcher: { _tag: "LivenessUnknown" },
      })
    }),
  )
})
