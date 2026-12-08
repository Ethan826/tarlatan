// `tl await <opId>` on a check (dogfood-26 ruling 6): started before the
// check ends, it waits past another check's end and returns the awaited
// check's `CheckEnded` once appended; while the launcher is gone and the
// last holder's group lives it keeps waiting; once neither is listed it
// reads the log once more and returns `NotRun(Interrupted)`. Bare
// `tl await` keeps its candidates and does not wait on a check.
// Counterexample: returning on any end.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import { AwaitNothingRunning, awaitPollMillis } from "../../src/domain/await.ts"
import {
  CheckNotRunReasons,
  Failed,
  NotRun,
  Passed,
} from "../../src/domain/check-endings.ts"
import {
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import {
  awaitedExit,
  fakeReads,
  launcherOf,
  listingOf,
  listed,
  logged,
  row,
  startedAwait,
  startText,
  startSeconds,
} from "./await-fixtures.ts"

/** The awaited check and an unrelated one, each with its launcher. */
const awaited: CheckIntended = intendedOn("ck-1", treeA)
const other: CheckIntended = intendedOn("ck-2", treeA)

/** The awaited check's holder, pid 700, which leads group 700. */
const holder = new CheckCommandStarted({
  opId: OpId.make("ck-1"),
  index: 1,
  holderPid: 700,
  holderStart: Option.some(startSeconds),
})

/** The log while both checks run. */
const running = [
  opened(),
  awaited,
  launcherOf("ck-1"),
  other,
  launcherOf("ck-2", 4343),
  holder,
]

/** An end of check `opId` with `outcome`. */
const endOf = (opId: string, outcome: CheckEnded["outcome"]) =>
  new CheckEnded({ opId: OpId.make(opId), outcome })

/** A listed member of group 700, not its leader, started with the holder. */
const groupMember = `  701   700 S    ${startText}     sleep\n`

/** The interrupted end `await` reads for the awaited check. */
const interrupted = endOf(
  "ck-1",
  new NotRun({ reason: CheckNotRunReasons.Interrupted }),
)

/** One poll interval passed. */
const onePoll = TestClock.adjust(awaitPollMillis)

describe("await on a check (dogfood-26 ruling 6)", () => {
  it.effect("waits past another check's end, then returns its own", () =>
    Effect.gen(function* () {
      const otherEnded = logged(...running, endOf("ck-2", new Failed()))
      const fake = fakeReads(
        [logged(...running), otherEnded],
        [listed(listingOf(row(4242)))],
      )
      const fiber = yield* startedAwait(fake, Option.some("ck-1"))
      yield* onePoll
      yield* onePoll
      expect(fiber.pollUnsafe()).toBeUndefined()
      const passed = endOf("ck-1", new Passed())
      fake.log.splice(0, fake.log.length, logged(...running, passed))
      yield* onePoll
      expect(yield* Fiber.join(fiber)).toEqual(passed)
    }),
  )

  it.effect("keeps waiting while the holder's group lives without tl", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [logged(...running)],
        [listed(listingOf(groupMember))],
      )
      const fiber = yield* startedAwait(fake, Option.some("ck-1"))
      yield* onePoll
      yield* onePoll
      expect(fiber.pollUnsafe()).toBeUndefined()
      fake.listings.splice(0, fake.listings.length, listed(listingOf(row(1))))
      yield* onePoll
      expect(yield* Fiber.join(fiber)).toEqual(interrupted)
    }),
  )

  it.effect("returns NotRun(Interrupted) once nothing is listed", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...running)], [listed(listingOf(row(1)))])
      const exit = yield* awaitedExit(fake, Option.some("ck-1"))
      expect(exit).toEqual(Exit.succeed(interrupted))
    }),
  )

  it.effect("leaves bare await's candidates without checks", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...running)], [])
      const exit = yield* awaitedExit(fake, Option.none())
      expect(Exit.findErrorOption(exit)).toEqual(
        Option.some(new AwaitNothingRunning()),
      )
    }),
  )
})
