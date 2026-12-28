// `next`'s text with an earlier finding whose id holds a line break and a
// later open one with a plain id (dogfood-55, fact 10; ruling 11, F1 of
// review my67jci9-quvwyu): the first finding's line carries the
// unprintable mark, as the awaited review's lines do, and the `overrule`
// line offers the second. Features chooses and judges the lines over the
// ledger; Format prints them. Counterexamples: no mark on another review's
// line; a search that stops at the first finding.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { LedgerFinding, LedgerOpen } from "../../src/domain/account-ledger.ts"
import { NextSummary } from "../../src/domain/next.ts"
import { reversiblyPrintable } from "../../src/domain/printable.ts"
import { judgedLines, nextCandidates } from "../../src/features/next.ts"
import { renderNext } from "../../src/format/next.ts"
import { unprintableMark } from "../../src/format/next-findings.ts"
import { corrected, good } from "../features/command-fixtures.ts"
import { stateOf } from "../features/next-fixtures.ts"
import { opId } from "../features/session-fixtures.ts"

/** Finding `findingId` of review op-2, open. */
const openFinding = (findingId: string) =>
  new LedgerFinding({
    qualifiedId: `${opId(2)}:${findingId}`,
    reviewOpId: opId(2),
    findingId,
    severity: "major",
    path: Option.none(),
    disposition: new LedgerOpen(),
  })

const ledger = [openFinding("F\n1"), openFinding("F2")]

/** `next`'s text after the correction, over `ledger`. */
const rendered = () => {
  const state = stateOf(corrected)
  const lines = judgedLines(nextCandidates(state, ledger), state, () => ({
    ...good,
    ledger,
  }))
  return renderNext(
    new NextSummary({
      state: "AwaitingHandoff",
      session: Option.none(),
      lastAttempt: Option.none(),
      rounds: Option.none(),
      awaitedReview: Option.none(),
      handoff: Option.none(),
      findingsDraft: Option.none(),
      lines,
      findingLedger: { entries: ledger, problems: [] },
    }),
  ).split("\n")
}

describe("next's text with an unprintable earlier finding", () => {
  it("marks its line and offers the next open finding", () => {
    const text = rendered()
    const marked = reversiblyPrintable(
      `finding ${opId(2)}:F\n1 major open ${unprintableMark}`,
    )
    expect(text).toContain(marked)
    const offered = text.filter((line) => line.startsWith("overrule "))
    expect(offered).toEqual([`overrule ${opId(2)}:F2: allowed`])
  })
})
