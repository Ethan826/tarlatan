import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import { awaitPollMillis } from "../../src/domain/await.ts"
import { Passed } from "../../src/domain/check-endings.ts"
import { CheckEnded } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import {
  finished,
  intended,
  launched,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import {
  alive,
  fakeReads,
  launcherOf,
  logged,
  startedAwait,
} from "./await-fixtures.ts"

describe("await iteration ordering (dogfood-49b1)", () => {
  it.effect(
    "checks the log and listing once per poll until the check ends",
    () =>
      Effect.gen(function* () {
        const running = [
          opened(),
          intendedOn("ck-1", treeA),
          launcherOf("ck-1"),
        ]
        const ended = new CheckEnded({
          opId: OpId.make("ck-1"),
          outcome: new Passed(),
        })
        const fake = fakeReads([logged(...running)], [alive()])
        const fiber = yield* startedAwait(fake, Option.some("ck-1"))
        expect(fake.trace).toEqual(["log", "log", "ps"])
        yield* TestClock.adjust(awaitPollMillis - 1)
        expect(fake.trace).toEqual(["log", "log", "ps"])
        yield* TestClock.adjust(1)
        expect(fake.trace).toEqual(["log", "log", "ps", "log", "ps"])
        yield* TestClock.adjust(awaitPollMillis)
        expect(fake.trace).toEqual([
          "log",
          "log",
          "ps",
          "log",
          "ps",
          "log",
          "ps",
        ])
        fake.log.splice(0, fake.log.length, logged(...running, ended))
        yield* TestClock.adjust(awaitPollMillis)
        expect(yield* Fiber.join(fiber)).toEqual(ended)
        expect(fake.trace).toEqual([
          "log",
          "log",
          "ps",
          "log",
          "ps",
          "log",
          "ps",
          "log",
        ])
      }),
  )

  it.effect(
    "checks the log and listing once per poll until the step ends",
    () =>
      Effect.gen(function* () {
        const running = [opened(), intended(1), launcherOf("op-1"), launched(1)]
        const fake = fakeReads([logged(...running)], [alive()])
        const fiber = yield* startedAwait(fake, Option.some("op-1"))
        expect(fake.trace).toEqual(["log", "log", "ps"])
        yield* TestClock.adjust(awaitPollMillis - 1)
        expect(fake.trace).toEqual(["log", "log", "ps"])
        yield* TestClock.adjust(1)
        expect(fake.trace).toEqual(["log", "log", "ps", "log", "ps"])
        yield* TestClock.adjust(awaitPollMillis)
        expect(fake.trace).toEqual([
          "log",
          "log",
          "ps",
          "log",
          "ps",
          "log",
          "ps",
        ])
        fake.log.splice(
          0,
          fake.log.length,
          logged(...running, finished(1, new Success()), reported(1)),
        )
        yield* TestClock.adjust(awaitPollMillis)
        expect(yield* Fiber.join(fiber)).toMatchObject({
          _tag: "AttemptRecorded",
          opId: "op-1",
        })
        expect(fake.trace).toEqual([
          "log",
          "log",
          "ps",
          "log",
          "ps",
          "log",
          "ps",
          "log",
        ])
      }),
  )
})
