// A review its reviewer marked incomplete, as `status` shows it
// (dogfood-32 ruling 4): the review, the reviewer's reason, the file that
// keeps the findings it reported (owner ruling R3 of dogfood-33) and how
// the owner can complete the review. No event records it; `status` reads it
// from the review's recorded handoff. A distinct outcome is a v0.4
// candidate (roadmap).
import { Schema } from "effect"
import { OpId } from "./ids.ts"

/**
 * The open session's latest review when it was recorded `Unclassified`
 * because of its `Review incomplete:` marker: its operation, the
 * reviewer's reason (its first 300 characters), the recovery, the
 * commands that complete the review, and the file that keeps the findings
 * it reported, none when it reported none (owner ruling R3).
 */
export const IncompleteReviewReport = Schema.Struct({
  opId: OpId,
  reason: Schema.String,
  recovery: Schema.String,
  findingsFile: Schema.Option(Schema.String),
})
/**
 * An incomplete review as status shows it; see
 * {@link IncompleteReviewReport}.
 */
export type IncompleteReviewReport = typeof IncompleteReviewReport.Type
