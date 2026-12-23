// The tree event `tl account`'s walk awaits after an event that production
// appends right before it (dogfood-40b1 review mxml0ey0-tof2hb F1;
// dogfood-40b2, re-gate mxmniwkq-g2b3o1 F1): an intent awaits its start's
// kept tree, a finish its end's, and a change's kept tree its own record.
// Apart from account-walk-steps.ts and account-walk-events.ts, which both
// make one, so each stays short.
import { Option, String } from "effect"
import {
  type UnsupportedReason,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import { AtEvent, Unsupported } from "../domain/account.ts"
import type { LogPosition } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"

/**
 * The tree event an event of operation `opId` awaits: production appends
 * `Intended` before its start's `SnapshotKept` (batch I) and `Finished`
 * before its end's (batch F), and a change's `SnapshotKept(KeptAtChange)`
 * right before its `ChangeRecorded` (change.ts), so the next tree event
 * must be that kept tree, or that change's record; `stop` is the walk's
 * stop, at the awaiting event, when it is not.
 */
export interface Pending {
  readonly opId: OpId
  readonly stop: Unsupported
}

/** The tree event awaited for `reason` by the event at `position`. */
export const pendingOf = (
  reason: UnsupportedReason,
  position: LogPosition,
  opId: OpId,
): Pending => ({
  opId,
  stop: new Unsupported({
    reason,
    where: new AtEvent({ position, opId: Option.some(opId) }),
    detail: String.empty,
  }),
})

/**
 * The record a change's tree kept at `position` awaits: its own
 * `ChangeRecorded`, next; the walk stops at the kept tree otherwise, so a
 * kept tree no record consumes is never passed over unread.
 */
export const changeAwaited = (position: LogPosition, opId: OpId): Pending =>
  pendingOf(UnsupportedReasons.ChangeSnapshotUnmatched, position, opId)
