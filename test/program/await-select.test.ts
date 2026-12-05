// `tl await` with no op id (dogfood-21 owner ruling 7; design claim A4):
// only an incomplete operation whose launcher start is recorded and seen
// alive in exactly one listing is chosen. A crashed task review, one with
// no start, and an attempt of an earlier closed session under the same
// tranche id never count; several alive are ambiguous in log order; a
// failed listing is no "nothing running"; and with no candidate holding a
// start, `ps` is never called, nor when the only operations with a start
// have already ended.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { CloseKinds, SessionId } from "../../src/domain/session.ts"
import {
  closed,
  endedByOwner,
  finished,
  intended,
  opened,
  reported,
} from "../features/session-fixtures.ts"
import { intent, record } from "../features/task-ruling-fixtures.ts"
import {
  awaitedExit,
  callsOf,
  fakeReads,
  launcherOf,
  listed,
  listingOf,
  logged,
  psFails,
  row,
} from "./await-fixtures.ts"

const earlier = SessionId.make("s-0")

/** An earlier session closed with attempt 7 incomplete, its launcher 7007. */
const closedSession = [
  opened(earlier),
  intended(7),
  launcherOf("op-7", 7007),
  closed(CloseKinds.Interrupted, earlier),
]

/** A crashed task review with its start, and one with none. */
const reviewsWithoutLauncher = [
  intent({ op: "tr-1" }),
  launcherOf("tr-1", 5001),
  intent({ op: "tr-2" }),
  launcherOf("tr-2", 5002, Option.none()),
]

/** The open session's attempt 1, its launcher 4242. */
const openAttempt = [opened(), intended(1), launcherOf("op-1")]

/** Every launcher but the crashed review's listed alive. */
const allButCrashed = listed(listingOf(row(4242), row(5002), row(7007)))

/**
 * Operations already ended, each with a launcher start that a listing
 * would show alive (correction finding F2): a step with its `Finished`
 * only, a step the owner ended, and a recorded task review. Each is the
 * log's only operation, so counting it as a candidate would take a listing.
 */
const endedOperations: ReadonlyArray<{
  readonly name: string
  readonly events: ReadonlyArray<ProjectEvent>
}> = [
  {
    name: "a finished step",
    events: [...openAttempt, finished(1, new Success())],
  },
  { name: "an owner-ended step", events: [...openAttempt, endedByOwner(1)] },
  {
    name: "a recorded task review",
    events: [
      intent({ op: "tr-5" }),
      launcherOf("tr-5"),
      record("tr-5", new Success(), Option.some([])),
    ],
  },
]

/** The failure an exit holds, for a partial match. */
const failed = <A, E>(exit: Exit.Exit<A, E>) =>
  Option.getOrUndefined(Exit.findErrorOption(exit))

describe("await with no op id (A4)", () => {
  it.effect("chooses the one open-session attempt alive, one listing", () =>
    Effect.gen(function* () {
      const before = [...closedSession, ...reviewsWithoutLauncher]
      const running = [...before, ...openAttempt]
      const ended = [...running, finished(1, new Success()), reported(1)]
      const fake = fakeReads(
        [logged(...running), logged(...ended)],
        [allButCrashed],
      )
      const exit = yield* awaitedExit(fake, Option.none())
      expect(Exit.getSuccess(exit)).toEqual(
        Option.some(expect.objectContaining({ opId: "op-1" })),
      )
      expect(callsOf(fake, "ps")).toBe(1)
    }),
  )

  it.effect("finds nothing running once that attempt is gone", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [logged(...closedSession, ...reviewsWithoutLauncher, opened())],
        [allButCrashed],
      )
      const exit = yield* awaitedExit(fake, Option.none())
      expect(failed(exit)).toMatchObject({ _tag: "AwaitNothingRunning" })
      expect(callsOf(fake, "ps")).toBe(1)
    }),
  )

  it.effect("chooses a live task review that is the only candidate", () =>
    Effect.gen(function* () {
      const review = [intent({ op: "tr-3" }), launcherOf("tr-3")]
      const recorded = record("tr-3", new Success(), Option.some([]))
      const fake = fakeReads(
        [logged(...review), logged(...review, recorded)],
        [listed(listingOf(row(4242)))],
      )
      const exit = yield* awaitedExit(fake, Option.none())
      expect(Exit.getSuccess(exit)).toEqual(Option.some(recorded))
    }),
  )

  it.effect("is ambiguous between two alive, in log order", () =>
    Effect.gen(function* () {
      const fake = fakeReads(
        [
          logged(
            intent({ op: "tr-b" }),
            launcherOf("tr-b", 4243),
            intent({ op: "tr-a" }),
            launcherOf("tr-a", 4242),
          ),
        ],
        [listed(listingOf(row(4242), row(4243)))],
      )
      const exit = yield* awaitedExit(fake, Option.none())
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitAmbiguous",
        opIds: ["tr-b", "tr-a"],
      })
    }),
  )

  it.effect("fails with the reason of a failed selection listing", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...openAttempt)], [psFails("no ps")])
      const exit = yield* awaitedExit(fake, Option.none())
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLivenessUnavailable",
        reason: "no ps",
      })
    }),
  )

  it.effect("fails when the selection listing does not decode", () =>
    Effect.gen(function* () {
      const fake = fakeReads([logged(...openAttempt)], [listed("garbage\n")])
      const exit = yield* awaitedExit(fake, Option.none())
      expect(failed(exit)).toMatchObject({
        _tag: "AwaitLivenessUnavailable",
      })
    }),
  )

  it.effect.each(endedOperations)(
    "never counts $name with a launcher start, ps unused",
    ({ events }) =>
      Effect.gen(function* () {
        const fake = fakeReads([logged(...events)])
        const exit = yield* awaitedExit(fake, Option.none())
        expect(failed(exit)).toMatchObject({ _tag: "AwaitNothingRunning" })
        expect(callsOf(fake, "ps")).toBe(0)
      }),
  )

  it.effect("finds nothing running with no start recorded, ps unused", () =>
    Effect.gen(function* () {
      const fake = fakeReads([
        logged(intent({ op: "tr-2" }), opened(), intended(1)),
      ])
      const exit = yield* awaitedExit(fake, Option.none())
      expect(failed(exit)).toMatchObject({ _tag: "AwaitNothingRunning" })
      expect(callsOf(fake, "ps")).toBe(0)
    }),
  )
})
