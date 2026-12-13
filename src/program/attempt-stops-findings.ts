// The launch stop over a findings file that breaks the findings file
// contract (dogfood-40a ruling 2), and how it is classified for the
// one-attempt waiver rule (waiver-expiry.ts): a refusal of the owner's
// file, as `FindingsFileUnreadable` is, so every armed waiver expires.
// Apart from attempt-stops.ts, which is at its length.
import { constant } from "effect/Function"
import type { FindingsFileMalformed } from "../domain/findings-file.ts"

/** A correction's stop over the shape of the owner's findings file. */
export type FindingsFileStop = FindingsFileMalformed

/** A deliberate refusal: every armed waiver expires. */
const refusal = constant(true)

/** A malformed findings file is a refusal (dogfood-40a ruling 2). */
export const findingsFileDecisions = {
  FindingsFileMalformed: refusal,
}
