// What a finding's settlements give the finding ledger (dogfood-56 rulings
// 10 and 11): the disposition "settled" when at least one is in force, the
// last such in the log being cited with the review that covered its
// change, and the last settlement that awaits a review, which the entry
// shows beside its disposition. A lapsed settlement gives neither. Pure and
// total; the states come from the fold (settlement-states.ts).
import { Array as Arr, Option } from "effect"
import {
  type CitedSettlement,
  type FindingDisposition,
  LedgerSettled,
} from "../domain/account-ledger.ts"
import type { OpId } from "../domain/ids.ts"
import {
  isAwaiting,
  isInForce,
  type SettlementShown,
} from "../domain/settlement-events.ts"

/** The settlements of finding `findingId` of `reviewOpId`, in log order. */
export const settlementsOfFinding = (
  settlements: ReadonlyArray<SettlementShown>,
  reviewOpId: OpId,
  findingId: string,
): ReadonlyArray<SettlementShown> =>
  Arr.filter(
    settlements,
    (shown) =>
      shown.settled.reviewOpId === reviewOpId &&
      shown.settled.findingId === findingId,
  )

/**
 * Settled (ruling 10): the last of `settlements` in force, with the review
 * that covers its change; none when none is in force.
 */
export const settledOf = (
  settlements: ReadonlyArray<SettlementShown>,
): Option.Option<FindingDisposition> =>
  Arr.findFirst(Arr.reverse(settlements), (shown) =>
    Option.map(
      Option.liftPredicate(shown.state, isInForce),
      (inForce): FindingDisposition =>
        new LedgerSettled({
          settlement: citedOf(shown),
          reviewOpId: inForce.reviewOpId,
        }),
    ),
  )

/** The last of `settlements` that awaits a review (ruling 11). */
export const lastAwaiting = (
  settlements: ReadonlyArray<SettlementShown>,
): Option.Option<CitedSettlement> =>
  Option.map(
    Arr.findLast(settlements, (shown) => isAwaiting(shown.state)),
    citedOf,
  )

/** A settlement as the ledger cites it. */
const citedOf = (shown: SettlementShown): CitedSettlement => ({
  changeOpId: shown.settled.changeOpId,
  by: shown.by,
  evidence: shown.settled.evidence,
})
