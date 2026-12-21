// The text a thrown value reports for a failure: its message, or a fixed
// reason when it carries none. The `tl-test` output modules share it, and
// so does snapshot-refs.ts (dogfood-49b1).
import { Predicate } from "effect"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** A thrown value's message. */
export const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
