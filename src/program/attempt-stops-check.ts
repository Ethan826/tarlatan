// The launch stops over a check's output file (dogfood-27 ruling 6), and
// how each is classified for the one-attempt waiver rule
// (waiver-expiry.ts): both are refusals, as `FindingsFileUnreadable` is,
// so every armed waiver expires. Apart from attempt-stops.ts, which is at
// its length.
import { constant } from "effect/Function"
import type {
  CheckOutputChanged,
  CheckOutputUnreadable,
} from "./check-output-errors.ts"

/** A review's stops over the output files of the check on its tree. */
export type CheckOutputStop = CheckOutputChanged | CheckOutputUnreadable

/** A deliberate refusal: every armed waiver expires. */
const refusal = constant(true)

/** Each output-file stop is a refusal (dogfood-27 ruling 6). */
export const checkOutputDecisions = {
  CheckOutputChanged: refusal,
  CheckOutputUnreadable: refusal,
}
