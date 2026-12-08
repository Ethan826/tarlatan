// Why a review stops over a check's output file (dogfood-27 ruling 6): the
// brief shows the tail of each output of the check that stands on the
// reviewed tree, read once and checked against the digest its
// `CheckCommandRecorded` records. Both are refusals, as
// `FindingsFileUnreadable` is: they stop the review before batch I and
// every armed waiver expires (attempt-stops-check.ts). Apart from
// session-errors.ts, which is near its length.
import { Schema } from "effect"
import { CheckIndex } from "../domain/check-events.ts"
import { OpId } from "../domain/ids.ts"

const checkOutputChangedClass = Schema.TaggedError<CheckOutputChanged>()

/**
 * The output file at `path` of entry `index` of check `opId` no longer has
 * the SHA-256 its `CheckCommandRecorded` records: any byte differs, the
 * part the brief would omit included (dogfood-27 ruling 6).
 */
export class CheckOutputChanged extends checkOutputChangedClass(
  "CheckOutputChanged",
  { opId: OpId, index: CheckIndex, path: Schema.String },
) {}

const checkOutputUnreadableClass = Schema.TaggedError<CheckOutputUnreadable>()

/**
 * The output file at `path` of entry `index` of check `opId` is missing,
 * is not a regular file (a FIFO, a directory, a link; finding F1 of review
 * mxey853a-cf34g0), or its record names it with no digest to check it by
 * (dogfood-27 ruling 6). Any other failure to read it is `StateFileFailed`,
 * which keeps the armed waivers.
 */
export class CheckOutputUnreadable extends checkOutputUnreadableClass(
  "CheckOutputUnreadable",
  { opId: OpId, index: CheckIndex, path: Schema.String },
) {}
