// What `tl account` printed before its section "Findings" (dogfood-53, fact
// 10), for the four cases of account-ledger-prefix.test.ts: the whole text
// and the whole JSON, as the base revision (3bd33c5) prints them. Each is a
// fixed literal in the module of its case, never computed, so that a line
// reworded or a key renamed on both sides of a comparison cannot pass.
import * as noFinding from "./account-ledger-prefix-none.ts"
import * as noFindingTo from "./account-ledger-prefix-none-to.ts"
import * as twoFindings from "./account-ledger-prefix-two.ts"
import * as twoFindingsTo from "./account-ledger-prefix-two-to.ts"

/** Each case's text and JSON, as they were before the section. */
export const printedBefore = {
  "no finding": noFinding,
  "no finding, to": noFindingTo,
  "two findings": twoFindings,
  "two findings, to": twoFindingsTo,
}

/** A case of the prefix test: its session, and whether it lands. */
export type PrefixCaseName = keyof typeof printedBefore
