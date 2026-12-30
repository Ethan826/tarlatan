// What `tl account`'s justification shows of settlements (dogfood-56
// ruling 13): on a finding's line, every settlement of the finding in log
// order with its change and state, as the fold judged it; on a logged
// change's row, each `FindingSettled` of the change, in log order, by
// qualified id with its evidence, read from the events alone, whatever the
// settlement's state and whether or not the ledger can read the finding.
// Each is a field only when there is one, so the account of a session with
// no settlement is as before. Pure and total.
import { Array as Arr, Schema } from "effect"
import type {
  ChangeJustified,
  ShownFinding,
} from "../domain/account-justification.ts"
import type { SettlementMark } from "../domain/account-settlements.ts"
import { type ChangeRecorded, FindingSettled } from "../domain/events.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SettlementShown } from "../domain/settlement-events.ts"

/**
 * Every settlement among `settlements` of finding `findingId` of
 * `reviewOpId`, in log order, with its change and state.
 */
export const settlementMarks = (
  settlements: ReadonlyArray<SettlementShown>,
  reviewOpId: OpId,
  findingId: string,
): Pick<ShownFinding, "settlements"> =>
  Arr.match(
    Arr.filter(
      settlements,
      (shown) =>
        shown.settled.reviewOpId === reviewOpId &&
        shown.settled.findingId === findingId,
    ),
    {
      onEmpty: () => ({}),
      onNonEmpty: (settled) => ({
        settlements: Arr.map(settled, (shown): SettlementMark => ({
          changeOpId: shown.settled.changeOpId,
          state: shown.state,
        })),
      }),
    },
  )

/** The findings `change` was logged as settling, in log order. */
export const changeSettles = (
  events: ReadonlyArray<ProjectEvent>,
  change: ChangeRecorded,
): Pick<ChangeJustified, "settles"> =>
  Arr.match(
    Arr.filter(
      Arr.filter(events, Schema.is(FindingSettled)),
      (settled) =>
        settled.sessionId === change.sessionId &&
        settled.changeOpId === change.opId,
    ),
    {
      onEmpty: () => ({}),
      onNonEmpty: (settled) => ({
        settles: Arr.map(settled, (each) => ({
          qualifiedId: qualifiedFindingId(each.reviewOpId, each.findingId),
          evidence: each.evidence,
        })),
      }),
    },
  )
