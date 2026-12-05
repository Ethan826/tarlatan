// `tl await`'s loop against its launcher (dogfood-21 owner ruling 7;
// design claims A1 to A3): it ends only on the awaited op's end record,
// never on a `Finished` alone, another op's report or the client's exit
// (A1); a launcher seen gone is decided by a log read taken after the
// listing, with each kind's own `next` (A2); and a zombie launcher with
// the recorded pid and start is gone (A3). An explicit `await` reads the
// log for its lookup and again in its first round, so in A2 and A3 the
// operation stays incomplete through both of those reads, and the trace
// shows the listing before the decisive read.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import { OpId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Launched } from "../../src/domain/step-events.ts"
import {
  endedByOwner,
  finished,
  intended,
  launched,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import { intent, record } from "../features/task-ruling-fixtures.ts"
import {
  alive,
  awaitedExit,
  fakeReads,
  gone,
  launcherOf,
  listed,
  listingOf,
  logFails,
  logged,
  row,
  startedAwait,
} from "./await-fixtures.ts"

const step = [opened(), intended(1), launcherOf("op-1"), launched(1)]
const ended = [...step, finished(1, new Success()), reported(1)]
const review = [intent({ op: "tr-1" }), launcherOf("tr-1")]

/**
 * The step launched with a client leader whose start was recorded (pgid
 * 101), a decoy no poll lists: its absence must not end the wait (A1).
 */
const knownLeader = [
  opened(),
  intended(1),
  launcherOf("op-1"),
  new Launched({
    opId: OpId.make("op-1"),
    pgid: 101,
    leaderStartedAt: Option.some("Thu Dec  3 09:15:03 2026"),
  }),
]

/**
 * The calls of an explicit `await` whose launcher is seen gone (ruling 7):
 * the lookup's read, the first round's read, the listing, then the
 * decisive read.
 */
const goneTrace = ["log", "log", "ps", "log"]

/** The failure an exit holds, for a partial match. */
const failed = <A, E>(exit: Exit.Exit<A, E>) =>
  Option.getOrUndefined(Exit.findErrorOption(exit))

describe("await waits for the end record (A1)", () => {
  it.effect(
    "goes on past a Finished with only another op's report, then ends",
    () =>
      Effect.gen(function* () {
        const finishedOnly = logged(
          ...knownLeader,
          intended(2),
          finished(1, new Success()),
          reported(2),
        )
        // Every poll lists the launcher alive and not the client leader.
        const fake = fakeReads([finishedOnly], [alive()])
        const fiber = yield* startedAwait(fake, Option.some("op-1"))
        yield* TestClock.adjust(2_000)
        yield* TestClock.adjust(2_000)
        yield* TestClock.adjust(2_000)
        expect(fiber.pollUnsafe()).toBeUndefined()
        expect(fake.trace.length).toBeGreaterThanOrEqual(8)
        fake.log.splice(
          0,
          fake.log.length,
          logged(...knownLeader, finished(1, new Success()), reported(1)),
        )
        yield* TestClock.adjust(2_000)
        const result = yield* Fiber.join(fiber)
        expect(result).toMatchObject({ _tag: "AttemptRecorded", opId: "op-1" })
      }),
  )
})

describe("a launcher seen gone (A2)", () => {
  it.effect("prints an end found on the read after the listing", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [logged(...step), logged(...step), logged(...ended)],
        [gone],
      )
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(Exit.getSuccess(exit)).toEqual(
        Option.some(expect.objectContaining({ opId: "op-1" })),
      )
      expect(fake.trace).toEqual(goneTrace)
    }),
  )

  it.effect("names status and step-ended when no end is on either read", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...step)], [gone])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLauncherGone",
        opId: "op-1",
        next: ["tl status", "tl step-ended op-1 --grant g-1"],
      })
      expect(fake.trace).toEqual(goneTrace)
    }),
  )

  it.effect("names task status with the review's recorded path", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...review)], [gone])
      const exit = yield* awaitedExit(fake, Option.some("tr-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLauncherGone",
        opId: "tr-1",
        next: ["tl task status /owner/tasks/task.md"],
      })
      expect(fake.trace).toEqual(goneTrace)
    }),
  )

  it.effect("names a task path with a space as one shell word", () =>
    Effect.gen(function* () {
      const spaced = [
        intent({ op: "tr-1", path: "/owner/tasks/my task.md" }),
        launcherOf("tr-1"),
      ]
      const fake = fakeReads([logged(...spaced)], [gone])
      const exit = yield* awaitedExit(fake, Option.some("tr-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLauncherGone",
        next: ["tl task status '/owner/tasks/my task.md'"],
      })
    }),
  )

  it.effect("prints a task review's record found after the listing", () =>
    Effect.gen(function* () {
      const recorded = record("tr-1", new Success(), Option.some([]))
      const fake = fakeReads(
        [logged(...review), logged(...review), logged(...review, recorded)],
        [gone],
      )
      const exit = yield* awaitedExit(fake, Option.some("tr-1"))
      expect(Exit.getSuccess(exit)).toEqual(Option.some(recorded))
      expect(fake.trace).toEqual(goneTrace)
    }),
  )

  it.effect("ends with the owner's end found after the listing", () =>
    Effect.gen(function* () {
      const owned = logged(...step, endedByOwner(1))
      const fake = fakeReads([logged(...step), logged(...step), owned], [gone])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitEndedByOwner",
        opId: "op-1",
      })
      expect(fake.trace).toEqual(goneTrace)
    }),
  )

  it.effect("ends with a failure of the read after the listing", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [logged(...step), logged(...step), logFails("busy")],
        [gone],
      )
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "ProjectLogError",
        reason: "busy",
      })
      expect(fake.trace).toEqual(goneTrace)
    }),
  )

  it.effect("is gone with the recorded pid and a start 3 s later", () =>
    Effect.gen(function* () {
      const later = listingOf(row(4242, "S", "Thu Dec  3 09:15:05 2026"))
      const fake = fakeReads([logged(...step)], [listed(later)])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({ _tag: "AwaitLauncherGone" })
      expect(fake.trace).toEqual(goneTrace)
    }),
  )
})

describe("a zombie launcher (A3)", () => {
  it.effect("is gone when listed in state Z with its pid and start", () =>
    Effect.gen(function* () {
      const zombie = listingOf(row(4242, "Z"))
      const fake = fakeReads([logged(...step)], [listed(zombie)])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLauncherGone",
        opId: "op-1",
      })
      expect(fake.trace).toEqual(goneTrace)
    }),
  )
})
