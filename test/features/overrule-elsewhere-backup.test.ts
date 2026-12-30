// An overrule elsewhere, then a back-up that makes its review the awaited
// one (dogfood-55 rulings 5 and 6, fact 5; new behavior): review op-2
// asks for changes on F1 and F2, a correction follows, both findings are
// overruled elsewhere, and a back-up to op-2 makes it the awaited review.
// With every other close check passing, `close --finished` is refused
// with the state's refusal alone, because the review does not pass on the
// new event, as the same log with `FindingOverruled` in its place shows;
// `overrule` then accepts each finding by its bare id, the close is
// allowed, and the ledger, and the shown finding the account's
// justification line prints, give the later ruling and note.
// Counterexamples: a review that passes on the new event; a finding stuck
// between the two refusals; the first note shown. The justification as
// `tl account` prints it, after the commands themselves appended each
// overrule, is checked in
// test/program/overrule-elsewhere-backup-shown.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import {
  LedgerFinding,
  LedgerOverruled,
} from "../../src/domain/account-ledger.ts"
import { FindingOverruledElsewhere } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  findingRecordsOf,
  shownFinding,
} from "../../src/features/account-finding-shown.ts"
import {
  changesAsked,
  corrected,
  decide,
  ok,
  refusals,
  wrongState,
} from "./command-fixtures.ts"
import { closeFinished, overrule } from "./command-rulings-fixtures.ts"
import { ledgerOf } from "./finding-ledger-oracle.ts"
import { backUp, toAttempt } from "./line-requests.ts"
import { mistakenOf } from "./overrule-elsewhere-history.ts"
import {
  finding,
  overruled,
  recorded,
  ruled,
  rulingId,
} from "./rulings-fixtures.ts"
import { opId, reported, sessionId } from "./session-fixtures.ts"

/** The note of the overrules elsewhere, before the later ones. */
const firstNote = "Answered by a logged change."

/** Overrule elsewhere of `findingId` of review n with ruling R`m`. */
const elsewhere = (n: number, findingId: string, m: number) => [
  ruled(m),
  new FindingOverruledElsewhere({
    sessionId,
    reviewOpId: opId(n),
    findingId,
    rulingId: rulingId(m),
    note: firstNote,
  }),
]

/**
 * Review op-2 asked for changes on F1 and F2, its report recorded so the
 * ledger lists it, then correction op-3.
 */
const fixed = [
  ...changesAsked,
  reported(2, Roles.Reviewer),
  recorded(2, ["F1", "F2"]),
  ...corrected.slice(changesAsked.length),
]

/** Both findings overruled elsewhere, then a back-up to op-2. */
const backedUp = [
  ...fixed,
  ...elsewhere(2, "F1", 1),
  ...elsewhere(2, "F2", 2),
  ...backUp(toAttempt(2)),
]

/** Both findings overruled again, during the awaited correction. */
const overruledAgain = [
  ...backedUp,
  ...overruled(2, "F1", 3),
  ...overruled(2, "F2", 4),
]

/** The ledger's dispositions of review op-2's finding `findingId`. */
const ledgerOf2 = (findingId: string) =>
  ledgerOf({
    events: overruledAgain,
    steps: [overruledAgain],
    handoffs: new Map(),
  })
    .entries.filter(Schema.is(LedgerFinding))
    .filter((entry) => entry.qualifiedId === `op-2:${findingId}`)
    .map((entry) => entry.disposition)

describe("an overrule elsewhere, then a back-up to its review", () => {
  it("refuses close --finished only because the review does not pass", () => {
    expect(refusals(closeFinished, backedUp)).toEqual([wrongState(backedUp)])
    expect(decide(closeFinished, mistakenOf(backedUp))).toEqual(ok)
  })

  it("accepts each finding again by its bare id, then allows the close", () => {
    expect(decide(overrule("F1"), backedUp)).toEqual(ok)
    expect(decide(overrule("F2"), backedUp)).toEqual(ok)
    const oneAgain = [...backedUp, ...overruled(2, "F1", 3)]
    expect(refusals(closeFinished, oneAgain)).toEqual([wrongState(oneAgain)])
    expect(decide(overrule("F2"), oneAgain)).toEqual(ok)
    expect(decide(closeFinished, overruledAgain)).toEqual(ok)
  })

  it("shows the later ruling and note in the ledger and the account", () => {
    const later = (m: number) =>
      new LedgerOverruled({
        overrule: {
          rulingId: rulingId(m),
          ruling: `Ruling ${String(m)}.`,
          note: "Not a defect.",
        },
      })
    expect(ledgerOf2("F1")).toEqual([later(3)])
    expect(ledgerOf2("F2")).toEqual([later(4)])
    const shown = shownFinding(
      findingRecordsOf(overruledAgain, []),
      opId(2),
      finding("F1"),
      Option.none(),
      Option.none(),
    )
    expect(shown.overruled).toEqual(Option.some(later(3).overrule))
  })
})
