// `tl await <opId>` before any wait (dogfood-21 owner rulings 7 and 8):
// an id no intent has is not found; an ended step or task review is
// printed and an owner-ended step refused, each read from the log alone
// with the fake `ps` never called; a failed first read ends `await` with
// that failure; an operation with no launcher start recorded is refused
// with no wait (A5); and an end recorded before dogfood-20 prints its cost
// as `CostUnrecorded`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { Crashed, Success } from "../../src/domain/outcomes.ts"
import { NoCostReported } from "../../src/domain/step-cost.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { AwaitedResult } from "../../src/program/await-reads.ts"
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
  awaitedExit,
  awaitOf,
  callsOf,
  costOf,
  fakeReads,
  launcherOf,
  logFails,
  logged,
} from "./await-fixtures.ts"

const step = [opened(), intended(1), launcherOf("op-1")]

/** The failure an exit holds, for a partial match. */
const failed = <A, E>(exit: Exit.Exit<A, E>) =>
  Option.getOrUndefined(Exit.findErrorOption(exit))

describe("await <opId> with no wait", () => {
  it.effect("does not find an id only an orphan Launched has", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...step, launched(5))])
      const exit = yield* awaitedExit(fake, Option.some("op-5"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitOpNotFound",
        opId: "op-5",
      })
      expect(callsOf(fake, "ps")).toBe(0)
    }),
  )

  it.effect("does not find an id that is nowhere in the log", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...step)])
      const exit = yield* awaitedExit(fake, Option.some("op-9"))
      expect(failed(exit)).toMatchObject({ _tag: "AwaitOpNotFound" })
    }),
  )

  it.effect("prints an ended step with ps never called", () =>
    Effect.gen(function* () {
      const fake = fakeReads([
        logged(
          ...step,
          finished(1, new Crashed({ signal: "SIGTERM" })),
          reported(1),
          costOf("op-1", new NoCostReported()),
        ),
      ])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(Exit.getSuccess(exit)).toEqual(
        Option.some(
          expect.objectContaining({
            _tag: "AttemptRecorded",
            opId: "op-1",
            grantId: "g-1",
            outcome: new Crashed({ signal: "SIGTERM" }),
            rawPath: "/state/op-1.jsonl",
            handoffPath: "/state/op-1.md",
            cost: new NoCostReported(),
          }),
        ),
      )
      expect(fake.trace).toEqual(["log"])
    }),
  )

  it.effect("prints an ended task review with ps never called", () =>
    Effect.gen(function* () {
      const recorded = record("tr-1", new Success(), Option.some([]))
      const fake = fakeReads([logged(intent({ op: "tr-1" }), recorded)])
      const exit = yield* awaitedExit(fake, Option.some("tr-1"))
      expect(Exit.getSuccess(exit)).toEqual(Option.some(recorded))
      expect(fake.trace).toEqual(["log"])
    }),
  )

  it.effect("refuses an owner-ended step with ps never called", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...step, endedByOwner(1))])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitEndedByOwner",
        opId: "op-1",
      })
      expect(fake.trace).toEqual(["log"])
    }),
  )

  it.effect("ends with a failed first log read", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logFails("disk gone")])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "ProjectLogError",
        reason: "disk gone",
      })
      expect(fake.trace).toEqual(["log"])
    }),
  )
})

describe("await <opId> with no launcher start recorded (A5)", () => {
  it.effect("refuses an operation with no LauncherRecorded", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(opened(), intended(1))])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLauncherUnknown",
        opId: "op-1",
      })
      expect(fake.trace).toEqual(["log"])
    }),
  )

  it.effect("refuses a LauncherRecorded without startedAt", () =>
    Effect.gen(function* () {
      const unstarted = launcherOf("op-1", 4242, Option.none())
      const fake = fakeReads([logged(opened(), intended(1), unstarted)])
      const exit = yield* awaitedExit(fake, Option.some("op-1"))
      expect(failed(exit)).toMatchObject({ _tag: "AwaitLauncherUnknown" })
      expect(fake.trace).toEqual(["log"])
    }),
  )
})

describe("an end recorded before dogfood-20", () => {
  it.effect("prints its cost as CostUnrecorded with no listing taken", () =>
    Effect.gen(function* () {
      const fake = fakeReads([
        logged(opened(), intended(1), finished(1, new Success()), reported(1)),
      ])
      const text = yield* printed(
        AwaitedResult,
        awaitOf(fake, Option.some("op-1")),
      )
      expect(JSON.parse(text)).toMatchObject({
        _tag: "AttemptRecorded",
        opId: "op-1",
        cost: { _tag: "CostUnrecorded" },
      })
      expect(callsOf(fake, "ps")).toBe(0)
    }),
  )
})
