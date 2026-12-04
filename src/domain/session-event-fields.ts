// The field schemas the session's events share, apart from the event
// modules so each of them can import them without a cycle.
import { Schema } from "effect"

/** A path as an event records it: any non-empty text, as given. */
export const pathText = Schema.String.check(Schema.isNonEmpty())

/** A wall-clock time in epoch milliseconds, never negative. */
export const epochMillis = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/** Free text an event records, which may not be empty. */
export const nonEmptyText = Schema.String.check(Schema.isNonEmpty())
