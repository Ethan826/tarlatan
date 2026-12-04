// The refusals of the ruling and overrule commands: one tagged reason each,
// apart from the session refusals they join in the Refusal union.
import { Schema } from "effect"
import { OpId, RulingId } from "../domain/ids.ts"

/**
 * `ruling add --supersedes` names ruling `rulingId`, which this session has not
 * recorded.
 */
export class RulingUnknown extends Schema.TaggedClass<RulingUnknown>()(
  "RulingUnknown",
  { rulingId: RulingId },
) {}

/**
 * `ruling add --supersedes` names ruling `rulingId`, which a later ruling
 * already superseded.
 */
export class RulingSuperseded extends Schema.TaggedClass<RulingSuperseded>()(
  "RulingSuperseded",
  { rulingId: RulingId },
) {}

const findingNotRecordedClass = Schema.TaggedClass<FindingNotRecorded>()
/**
 * The review awaiting its handoff recorded no finding `findingId`: no
 * such id, or no `FindingsRecorded` at all (a review run before
 * dogfood-6).
 */
export class FindingNotRecorded extends findingNotRecordedClass(
  "FindingNotRecorded",
  { findingId: Schema.String },
) {}

/**
 * `overrule <reviewOpId>:<findingId>` names review `reviewOpId`, which is
 * not `awaitedOpId`, the review whose correction the session awaits
 * (dogfood-14 owner ruling 6). Finding ids restart in each review, so a
 * finding of an earlier review is never overruled in the awaited one's
 * name.
 */
export class ReviewNotAwaited extends Schema.TaggedClass<ReviewNotAwaited>()(
  "ReviewNotAwaited",
  {
    reviewOpId: OpId,
    awaitedOpId: OpId,
  },
) {}

const findingOverruledAlreadyClass =
  Schema.TaggedClass<FindingOverruledAlready>()
/**
 * Finding `findingId` of the review awaiting its handoff is already overruled.
 */
export class FindingOverruledAlready extends findingOverruledAlreadyClass(
  "FindingOverruledAlready",
  { findingId: Schema.String },
) {}
