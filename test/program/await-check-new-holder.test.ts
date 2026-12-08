// `tl await <opId>` on a check whose next holder is recorded between the
// round's read of the log and its listing (correction F1 of review
// mxe4ebka-qkut4m): the launcher and the old holder's group are gone from
// the listing, and only the new holder's group lives. The wait goes on and
// judges the new holder, and returns `NotRun(Interrupted)` only once that
// group is gone too. Counterexample: `NotRun(Interrupted)` from a listing
// judged against the old holder while the new group lives.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import { awaitPollMillis } from "../../src/domain/await.ts"
import { CheckNotRunReasons, NotRun } from "../../src/domain/check-endings.ts"
import {
  CheckCommandStarted,
  CheckEnded,
  type CheckIntended,
} from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import {
  fakeReads,
  launcherOf,
  listed,
  listingOf,
  logged,
  row,
  startedAwait,
  startSeconds,
  startText,
} from "./await-fixtures.ts"

/** The awaited check. */
const awaited: CheckIntended = intendedOn("ck-1", treeA)

/** The holder of entry `index` of the awaited check, pid `pid`. */
const holderAt = (index: number, pid: number) =>
  new CheckCommandStarted({
    opId: OpId.make("ck-1"),
    index,
    holderPid: pid,
    holderStart: Option.some(startSeconds),
  })

/** The log with the setup's holder, 700, last started. */
const setupRunning = logged(
  opened(),
  awaited,
  launcherOf("ck-1"),
  holderAt(0, 700),
)

/** The log once the command's holder, 800, was recorded. */
const commandRunning = logged(
  opened(),
  awaited,
  launcherOf("ck-1"),
  holderAt(0, 700),
  holderAt(1, 800),
)

/** A listed member of group 800, not its leader, started with the holder. */
const newGroupMember = `  801   800 S    ${startText}     sleep\n`

/** One poll interval passed. */
const onePoll = TestClock.adjust(awaitPollMillis)

describe("await on a check whose holder changed (correction F1)", () => {
  it.effect("waits while the newly recorded holder's group lives", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [setupRunning, setupRunning, commandRunning],
        [listed(listingOf(newGroupMember))],
      )
      const fiber = yield* startedAwait(fake, Option.some("ck-1"))
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* onePoll
      yield* onePoll
      expect(fiber.pollUnsafe()).toBeUndefined()
      fake.listings.splice(0, fake.listings.length, listed(listingOf(row(1))))
      yield* onePoll
      expect(yield* Fiber.join(fiber)).toEqual(
        new CheckEnded({
          opId: OpId.make("ck-1"),
          outcome: new NotRun({ reason: CheckNotRunReasons.Interrupted }),
        }),
      )
    }),
  )
})
