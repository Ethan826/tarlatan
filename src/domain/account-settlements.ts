// What `tl account`'s justification holds of settlements (dogfood-56
// ruling 13): each settlement of a finding with its change and state, and
// each finding a logged change was recorded as settling with its evidence.
// Apart from account-justification.ts, which uses them, so that module
// stays within its length.
import { Schema } from "effect"
import { OpId } from "./ids.ts"
import { SettlementState } from "./settlement-events.ts"

/**
 * One settlement of a finding as its justification line shows it: the
 * settling change and the state.
 */
export const SettlementMark = Schema.Struct({
  changeOpId: OpId,
  state: SettlementState,
})
/** A settlement as a finding's line shows it; see {@link SettlementMark}. */
export type SettlementMark = typeof SettlementMark.Type

/**
 * A finding a logged change was recorded as settling: its qualified id
 * and the evidence, whatever the settlement's state.
 */
export const ChangeSettles = Schema.Struct({
  qualifiedId: Schema.String,
  evidence: Schema.String,
})
/** A finding a change settles; see {@link ChangeSettles}. */
export type ChangeSettles = typeof ChangeSettles.Type
