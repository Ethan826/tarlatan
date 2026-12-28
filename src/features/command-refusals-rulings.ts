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

/**
 * `overrule <reviewOpId>:<findingId>`, outside the awaited review's
 * recorded findings, names a finding the open session's ledger does not
 * list (dogfood-55 ruling 9): the review is not in the ledger (unknown, a
 * task review, or another session's), or its findings, which could be
 * read, hold no `findingId`.
 */
export class FindingNotListed extends Schema.TaggedClass<FindingNotListed>()(
  "FindingNotListed",
  { reviewOpId: OpId, findingId: Schema.String },
) {}

const findingsUnreadableClass = Schema.TaggedClass<FindingsUnreadable>()
/**
 * `overrule <reviewOpId>:<findingId>`, outside the awaited review's
 * recorded findings, names a review whose findings the ledger cannot read,
 * for `reason`, the ledger's own: its handoff is missing, changed, or
 * holds a block that does not decode (dogfood-55 ruling 9). Never "not
 * recorded", since nobody could read what the review reported.
 */
export class FindingsUnreadable extends findingsUnreadableClass(
  "FindingsUnreadable",
  { reviewOpId: OpId, findingId: Schema.String, reason: Schema.String },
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

const findingOverruledAlreadyClass =
  Schema.TaggedClass<FindingOverruledAlready>()
/**
 * Finding `findingId` is already overruled (dogfood-55 ruling 6): during
 * its review's correction, by a `FindingOverruled`; elsewhere, by an
 * overrule of either kind.
 */
export class FindingOverruledAlready extends findingOverruledAlreadyClass(
  "FindingOverruledAlready",
  { findingId: Schema.String },
) {}
