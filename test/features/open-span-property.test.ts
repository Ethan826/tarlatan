// The open session's span is found from the last opening alone (dogfood-55
// ruling 11, F3 of review my67jci9-quvwyu; fact 12): for any log, built
// from the session-line property's generated sessions (session-line.ts's
// generator) put one after another, `openSpanOf` equals the last span of
// `spansOf` when that span is open, and is none otherwise. The run covers
// a log with no opening, one whose last session closed, one session id
// opened twice, and an opening with no close before it. Counterexamples: a
// session opened again after a close, or one ended by the next opening,
// read wrongly.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"
import {
  type LoggedEvent,
  SessionClosed,
  SessionOpened,
} from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { spansOf } from "../../src/features/account-session.ts"
import { openSpanOf } from "../../src/features/finding-ledger-session.ts"
import { logOf } from "./account-fixtures.ts"
import { propertyInput, runs, seed } from "./session-line-launch-checks.ts"
import { run } from "./session-line-step-checks.ts"
import { sessionId } from "./session-fixtures.ts"

/** The close of the generated session. */
const closed = new SessionClosed({
  sessionId,
  how: CloseKinds.Abandoned,
  note: "closed",
  attests: Option.none(),
})

/** The generated session `choices` give, as the property appends it. */
const sessionOf = (choices: ReadonlyArray<number>) =>
  Option.match(Arr.last(run(choices)), {
    onNone: (): ReadonlyArray<ProjectEvent> => [],
    onSome: (step) => step.model.events,
  })

/** The logs built from one generated session, by name. */
const logsOf = (session: ReadonlyArray<ProjectEvent>) => ({
  noOpening: session.filter((event) => !Schema.is(SessionOpened)(event)),
  empty: [],
  open: session,
  lastClosed: [...session, closed],
  reopened: [...session, closed, ...session],
  reopenedClosed: [...session, closed, ...session, closed],
  openedTwice: [...session, ...session],
  openedTwiceClosed: [...session, ...session, closed],
})

/** The span `spansOf` gives last, when it is open. */
const lastOpenSpan = (logged: ReadonlyArray<LoggedEvent>) =>
  Option.filter(Arr.last(spansOf(logged)), (span) =>
    Option.isNone(span.closedAt),
  )

/** What one log showed: whether it had an opening and an open span. */
interface Seen {
  readonly openings: number
  readonly open: boolean
}

/** Asserts fact 12 over one log, and what it showed. */
const agreesOn = (events: ReadonlyArray<ProjectEvent>): Seen => {
  const logged = logOf(events)
  const found = openSpanOf(logged)
  expect(found).toEqual(lastOpenSpan(logged))
  return {
    openings: events.filter(Schema.is(SessionOpened)).length,
    open: Option.isSome(found),
  }
}

const fixedRun = Effect.gen(function* () {
  const seen: Array<Record<string, Seen>> = []
  const result = yield* Arbitrary.checkEffect(
    propertyInput,
    ({ choices }) => {
      const logs = logsOf(sessionOf(choices))
      seen.push(
        Object.fromEntries(
          Object.entries(logs).map(([name, log]) => [name, agreesOn(log)]),
        ),
      )
      return true
    },
    { runs, seed },
  )
  expect(result).toEqual({ _tag: "Passed", runs, discards: 0 })
  expect(seen.some((each) => each.noOpening?.openings === 0)).toBe(true)
  expect(seen.some((each) => each.lastClosed?.open === false)).toBe(true)
  expect(seen.some((each) => each.reopened?.open === true)).toBe(true)
  expect(seen.some((each) => each.reopenedClosed?.open === false)).toBe(true)
  expect(seen.some((each) => each.openedTwice?.open === true)).toBe(true)
  expect(seen.some((each) => each.openedTwiceClosed?.open === false)).toBe(true)
})

describe("the open session's span from the last opening", () => {
  it.effect("equals the last span of spansOf when it is open", () => fixedRun)
})
