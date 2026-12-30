// The change lists over the fixed histories (dogfood-56 fact 8; review
// my7pzfyl-g3mm42 F2): every case of facts 6 and 7 (settlement-fixed.ts),
// beside the generated ones of change-lists-property.test.ts. After every
// event the list holds no change twice, and holds a change right after it
// is logged; after the last, it is the list worked out by hand, and a
// settlement in force cites a review that recorded its findings, launched
// after the change, handed exactly the current tree and ending on it with
// its end kept, a tree other than the one its finding was raised against.
// Where a history gives its settlements' states (R10), they are those.
// Every settlement in them is one ruling 7 accepts, and the rules allow
// each of its launches, retries, back-ups and changes in the log before
// it (settlement-fixed-writable.ts; coordinator ruling R15, review
// my95ox2f-f12lh8 F2), but in the histories from before 0.3.0, which the
// rules refuse (settlement-fixed-old.ts). Counterexamples: a rule right
// only without back-ups or undoing; a settlement in force on a tree no
// review saw; a fixed case whose settlement or command the rules refuse.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import {
  ChangeRecorded,
  FindingsRecorded,
  Intended,
} from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { SettlementInForce } from "../../src/domain/settlement-events.ts"
import { currentChangeList } from "../../src/features/session.ts"
import { settlementsOf, statesAfter } from "./settlement-cases.ts"
import { type FixedHistory, fixedHistories } from "./settlement-fixed.ts"
import { isOldLog } from "./settlement-fixed-old.ts"
import {
  refusedCommands,
  writableChecked,
} from "./settlement-fixed-writable.ts"
import { refusedSettlements } from "./settlement-history-paths.ts"
import { handedTreeIn, keptEndIn } from "./settlement-history-trees.ts"

/** Long enough to fold every prefix of a history on a busy runner. */
const fixedTimeoutMillis = 60_000

/** The current change list after `events`; empty when none. */
const listAfter = (events: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(currentChangeList(events), () => [])

/** Claims 1 and 2 after every prefix of `history`'s log. */
const everyPrefix = (history: FixedHistory) => {
  history.events.forEach((event, index) => {
    const list = listAfter(history.events.slice(0, index + 1))
    expect(new Set(list).size, history.name).toBe(list.length)
    if (Schema.is(ChangeRecorded)(event))
      expect(list, history.name).toContain(event.opId)
  })
}

/** The index of the first event of `events` that `matches` accepts. */
const indexOf = (
  events: ReadonlyArray<ProjectEvent>,
  matches: (event: ProjectEvent) => boolean,
) => events.findIndex(matches)

/** Claims 3 and 4 for each settlement in force after `history`. */
const inForceClaims = (history: FixedHistory) => {
  settlementsOf(history.events).forEach((shown) => {
    if (!Schema.is(SettlementInForce)(shown.state)) return
    const { events, name } = history
    const cited = shown.state.reviewOpId
    const current = Option.some(history.current)
    const recorded = events.some(
      (event) =>
        Schema.is(FindingsRecorded)(event) && event.reviewOpId === cited,
    )
    expect(recorded, name).toBe(true)
    const launched = indexOf(
      events,
      (event) => Schema.is(Intended)(event) && event.opId === cited,
    )
    const changed = indexOf(
      events,
      (event) =>
        Schema.is(ChangeRecorded)(event) &&
        event.opId === shown.settled.changeOpId,
    )
    expect(launched, name).toBeGreaterThan(changed)
    expect(handedTreeIn(events, cited), name).toEqual(current)
    expect(keptEndIn(events, cited), name).toEqual(current)
    expect(handedTreeIn(events, shown.settled.reviewOpId), name).not.toEqual(
      current,
    )
  })
}

describe("the change lists over the fixed histories of facts 6 and 7", () => {
  it.each(fixedHistories)(
    "$name",
    (history) => {
      expect(refusedSettlements(history.events)).toEqual([])
      if (isOldLog(history))
        expect(refusedCommands(history.events).length).toBeGreaterThan(0)
      else writableChecked(history.events, history.name)
      everyPrefix(history)
      expect(listAfter(history.events)).toEqual(history.list)
      inForceClaims(history)
      if (history.states !== undefined)
        expect(statesAfter(history.events)).toEqual(history.states)
    },
    fixedTimeoutMillis,
  )
})
