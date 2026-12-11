// The launch stops over the changes a review or correction brief shows,
// and how each is classified for the one-attempt waiver rule
// (waiver-expiry.ts). A change's patch that changed or cannot be read is a
// refusal, as the findings file is (dogfood-25 owner ruling 14), and so is
// a brief too large for one argument (finding F1 of review
// mxdl9zjt-ac9eg2); an earlier change whose paths could not be compared is
// a git read that failed, as `ChangedPathsUnread` is (dogfood-37 ruling 3).
// Apart from attempt-stops.ts, which is at its length.
import { constant } from "effect/Function"
import type {
  BriefTooLarge,
  ChangePatchChanged,
  ChangePatchUnreadable,
  EarlierChangeUncompared,
} from "./session-errors.ts"

/** A launch's stops over the changes its brief shows. */
export type ChangeStop =
  | BriefTooLarge
  | ChangePatchChanged
  | ChangePatchUnreadable
  | EarlierChangeUncompared

/** A deliberate refusal: every armed waiver expires. */
const refusal = constant(true)

/** A failure to read, write or run: no waiver expires. */
const failure = constant(false)

/**
 * The patches and the brief's size are refusals; a comparison of an
 * earlier change that could not be read is a failure (dogfood-37 ruling 3).
 */
export const changeDecisions = {
  BriefTooLarge: refusal,
  ChangePatchChanged: refusal,
  ChangePatchUnreadable: refusal,
  EarlierChangeUncompared: failure,
}
