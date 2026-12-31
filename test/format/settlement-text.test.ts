// What `next`'s text and `tl account` say of settlements (dogfood-56
// rulings 12 and 13, facts 5 and 14). In `next`, a finding of an earlier
// review with a settlement awaiting a review is listed, its disposition
// followed by "; settlement by change <op> awaits a review", and a settled
// one is only counted, "settled" coming right after "overruled" in the
// count, printed when it is zero. In the account's section "Findings" a
// settled finding gives its change, who logged it, the evidence and the
// review; an awaiting settlement follows the disposition. A justification
// line lists every settlement of the finding with its state, after the
// words it has today, and never "no settlement recorded" beside one; a
// change's row lists each finding it settles, with the evidence.
// Counterexamples: "no settlement recorded" beside a settlement; only the
// last settlement listed; a settled finding listed as still needed.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { ChangeJustified } from "../../src/domain/account-justification.ts"
import {
  LedgerFinding,
  LedgerOpen,
  LedgerSettled,
} from "../../src/domain/account-ledger.ts"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  SettlementAwaiting,
  SettlementInForce,
  SettlementLapsed,
} from "../../src/domain/settlement-events.ts"
import { ledgerCount } from "../../src/format/account-ledger.ts"
import {
  overruledText,
  settlementsText,
  settlesLines,
} from "../../src/format/account-settlements.ts"
import { otherLedgerLines } from "../../src/format/next-ledger.ts"

const op = (name: string) => OpId.make(name)

/** A settlement as the ledger cites it, of change `change`. */
const cited = (change: string) => ({
  changeOpId: op(change),
  by: ChangeAuthors.Coordinator,
  evidence: "Fixed.",
})

/** Finding `id` of op-2, open, with change op-c1's settlement awaiting. */
const awaiting = (id: string) =>
  new LedgerFinding({
    qualifiedId: `op-2:${id}`,
    reviewOpId: op("op-2"),
    findingId: id,
    severity: "major",
    path: Option.some("a.ts"),
    disposition: new LedgerOpen(),
    awaitingSettlement: Option.some({
      ...cited("op-c1"),
      notCounted: Option.none(),
    }),
  })

/** Finding `id` of op-2, settled by op-c1 and seen by op-3. */
const settledFinding = (id: string) =>
  new LedgerFinding({
    qualifiedId: `op-2:${id}`,
    reviewOpId: op("op-2"),
    findingId: id,
    severity: "minor",
    path: Option.some("a.ts"),
    disposition: new LedgerSettled({
      settlement: cited("op-c1"),
      reviewOpId: op("op-3"),
    }),
  })

describe("settlements in next's text (fact 5)", () => {
  it("lists an awaiting settlement, and only counts a settled finding", () => {
    const lines = otherLedgerLines(
      { entries: [awaiting("F1"), settledFinding("F2")], problems: [] },
      Option.none(),
    )
    expect(lines).toEqual([
      "finding op-2:F1 major open; settlement by change op-c1 awaits a review",
      "finding ledger: 2 findings: 0 overruled; 1 settled; " +
        "0 answered, reviewed; 0 answered, not reviewed; 0 not attributable; " +
        "0 superseded; 1 open",
    ])
  })

  it("prints the settled count when it is zero", () => {
    expect(ledgerCount([awaiting("F1")])).toContain("0 overruled; 0 settled;")
  })
})

describe("settlements in tl account (fact 14)", () => {
  const shown = {
    qualifiedId: "op-2:F1",
    severity: "major",
    path: Option.some("a.ts"),
    edited: Option.none(),
    answeredBy: Option.some(1),
    overruled: Option.none(),
    namedBy: [],
  }

  it("lists every settlement of a finding with its state", () => {
    const marked = {
      ...shown,
      settlements: [
        {
          changeOpId: op("op-c1"),
          state: new SettlementInForce({ reviewOpId: op("op-3") }),
        },
        { changeOpId: op("op-c2"), state: new SettlementAwaiting() },
        { changeOpId: op("op-c3"), state: new SettlementLapsed() },
      ],
    }
    expect(`${overruledText(marked)}${settlementsText(marked)}`).toBe(
      "; not overruled; settled by change op-c1 (in force, review op-3), " +
        "change op-c2 (awaiting a review), change op-c3 (lapsed)",
    )
  })

  it("says no settlement recorded only with no settlement", () => {
    expect(`${overruledText(shown)}${settlementsText(shown)}`).toBe(
      "; not overruled; no settlement recorded",
    )
  })

  it("lists on a change's row each finding it settles, and evidence", () => {
    const row = new ChangeJustified({
      note: "Named Ada.",
      named: [],
      settles: [
        { qualifiedId: "op-2:F1", evidence: "Fixed F1." },
        { qualifiedId: "op-2:F2", evidence: "Fixed F2." },
      ],
    })
    expect(settlesLines("- row 3, change", row)).toEqual([
      "- row 3, change: settles op-2:F1; evidence: Fixed F1.",
      "- row 3, change: settles op-2:F2; evidence: Fixed F2.",
    ])
    expect(
      settlesLines(
        "- row 3, change",
        new ChangeJustified({ note: "n", named: [] }),
      ),
    ).toEqual([])
  })
})
