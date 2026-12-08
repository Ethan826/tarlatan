// `tl await <opId>` on a check whose listing cannot be read (dogfood-26
// ruling 5, correction F6): the wait is refused at once with
// `ProcessListingUnreadable`, as admission refuses, after exactly one
// listing, and before a short timeout can pass. Counterexample: a retry of
// the listing that ends in `AwaitTimedOut` or `AwaitLivenessUnavailable`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import {
  CheckCommandStarted,
  type CheckIntended,
} from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import {
  callsOf,
  fakeReads,
  launcherOf,
  logged,
  psFails,
  startedAwait,
  startSeconds,
} from "./await-fixtures.ts"

/** The awaited check, with its launcher and its holder, and no end. */
const awaited: CheckIntended = intendedOn("ck-1", treeA)

/** The log while the check has no end. */
const running = logged(
  opened(),
  awaited,
  launcherOf("ck-1"),
  new CheckCommandStarted({
    opId: OpId.make("ck-1"),
    index: 1,
    holderPid: 700,
    holderStart: Option.some(startSeconds),
  }),
)

/** The awaited check's op id, and a timeout of one second. */
const checkId = Option.some("ck-1")
const oneSecond = Option.some(1)

/** The refusal of a listing that failed for `reason`, as it is matched. */
const refusedFor = (reason: string) => ({
  _tag: "CommandRefused",
  reasons: [{ _tag: "ProcessListingUnreadable", reason }],
})

/** The failure of an exit, or a defect when it did not fail. */
const failureIn = <A, E>(exit: Exit.Exit<A, E> | undefined) =>
  Option.getOrElse(
    Option.flatMap(Option.fromNullishOr(exit), Exit.findErrorOption),
    () => expect.unreachable("the wait did not fail"),
  )

describe("await on a check with an unreadable listing (correction F6)", () => {
  it.effect("refuses ProcessListingUnreadable before the timeout", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [running, running, running, running, running, running],
        [
          psFails("ps: denied"),
          psFails("ps: denied"),
          psFails("ps: denied"),
          psFails("ps: denied"),
          psFails("ps: denied"),
          psFails("ps: denied"),
        ],
      )
      const fiber = yield* startedAwait(fake, checkId, oneSecond)
      yield* TestClock.adjust(5000)
      const exit = yield* Fiber.await(fiber)
      expect(failureIn(exit)).toMatchObject(refusedFor("ps: denied"))
      expect(callsOf(fake, "ps")).toBe(1)
    }),
  )

  it.effect("refuses on the first round, with no time passing", () =>
    Effect.gen(function* () {
      const fake = fakeReads([running, running], [psFails("ps: gone")])
      const fiber = yield* startedAwait(fake, checkId, oneSecond)
      expect(failureIn(fiber.pollUnsafe())).toMatchObject(
        refusedFor("ps: gone"),
      )
    }),
  )
})
