// What justified each step of `tl account` (dogfood-40b2 rulings 1 to 3):
// for the implementer, the task and the work present at open; for a
// correction, the findings copy its approval's digest names, read by the
// findings file contract when it keeps it, or printed whole as free-form,
// or missing, or the stopped review's handoff unreadable; for a logged
// change, its note and the findings it names; for any other row, nothing.
// Built by Features into the one account structure, rendered by Format.
import { Option, Schema } from "effect"
import { OpId, RulingId } from "./ids.ts"
import { Sha256 } from "./session.ts"
import { ChangeSettles, SettlementMark } from "./account-settlements.ts"

/**
 * The ruling beside an overrule of a finding (ruling 3): its id, its text
 * as recorded and the owner's note on the overrule.
 */
export const OverruleShown = Schema.Struct({
  rulingId: RulingId,
  ruling: Schema.String,
  note: Schema.String,
})
/** An overrule as shown; see {@link OverruleShown}. */
export type OverruleShown = typeof OverruleShown.Type

const fileLineEditedClass = Schema.TaggedClass<FileLineEdited>()

/**
 * The copy's `File:` line names `line`, not the recorded finding's `file`
 * (ruling 2): shown beside the recorded path, never in its place.
 */
export class FileLineEdited extends fileLineEditedClass("FileLineEdited", {
  line: Schema.String,
}) {}

const fileLineMissingClass = Schema.TaggedClass<FileLineMissing>()

/** The copy's section has no `File:` line for a finding that names one. */
export class FileLineMissing extends fileLineMissingClass(
  "FileLineMissing",
  {},
) {}

/**
 * One finding of a corrected review as the account shows it (rulings 2
 * and 3): its qualified id and recorded severity, the path its recorded
 * `file` names (a trailing `:<digits>` removed), the copy's edited or
 * missing `File:` line, the round of the correction that answered it (none
 * when the copy left it out), its overrule with the ruling, and the logged
 * changes whose note names it. Since dogfood-56 (ruling 13), every
 * settlement of the finding in log order, the key absent with none.
 */
export const ShownFinding = Schema.Struct({
  qualifiedId: Schema.String,
  severity: Schema.String,
  path: Schema.OptionFromOptionalKey(Schema.String),
  edited: Schema.OptionFromOptionalKey(
    Schema.Union([FileLineEdited, FileLineMissing]),
  ),
  answeredBy: Schema.OptionFromOptionalKey(Schema.Int),
  overruled: Schema.OptionFromOptionalKey(OverruleShown),
  namedBy: Schema.Array(OpId),
  settlements: Schema.optionalKey(Schema.Array(SettlementMark)),
})
/** A finding as shown; see {@link ShownFinding}. */
export type ShownFinding = typeof ShownFinding.Type

/**
 * A findings copy that keeps the findings file contract (dogfood-40a),
 * found at `path`: the findings it answered, those of the corrected review
 * it left out, and the owner's notes verbatim, when it has them.
 */
export class ContractCopy extends Schema.TaggedClass<ContractCopy>()(
  "ContractCopy",
  {
    path: Schema.String,
    answered: Schema.Array(ShownFinding),
    leftOut: Schema.Array(ShownFinding),
    notes: Schema.OptionFromOptionalKey(Schema.String),
  },
) {}

/**
 * A findings copy at `path` that does not keep the contract, printed whole
 * as `text` (ruling 1); the account is not incomplete for it.
 */
export class FreeFormCopy extends Schema.TaggedClass<FreeFormCopy>()(
  "FreeFormCopy",
  { path: Schema.String, text: Schema.String },
) {}

/**
 * No file in the state directory holds the bytes of digest `sha256`, or the
 * correction's approval recorded none (ruling 1): the account is incomplete.
 */
export class CopyMissing extends Schema.TaggedClass<CopyMissing>()(
  "CopyMissing",
  { sha256: Schema.OptionFromOptionalKey(Sha256) },
) {}

const handoffUnreadableClass = Schema.TaggedClass<HandoffUnreadable>()

/**
 * The stopped review `reviewOpId`'s handoff is missing, not at its recorded
 * digest, or reports no findings that can be read, as `detail` says (ruling
 * 2): the account is incomplete, and nothing falls back to the copy. The
 * approved copy is still looked for by its digest, and `copyMissing` holds
 * its absence when no file holds it (ruling 1; gate mxnuzell-xkvex0 F3).
 */
export class HandoffUnreadable extends handoffUnreadableClass(
  "HandoffUnreadable",
  {
    reviewOpId: OpId,
    detail: Schema.String,
    copyMissing: Schema.OptionFromOptionalKey(CopyMissing),
  },
) {}

/** What a correction's findings copy showed; see the members. */
export const CopyShown = Schema.Union([
  ContractCopy,
  FreeFormCopy,
  CopyMissing,
  HandoffUnreadable,
])
/** A correction's copy as shown; see {@link CopyShown}. */
export type CopyShown = typeof CopyShown.Type

/** A path a correction changed and the answered findings naming it. */
export const PathFindings = Schema.Struct({
  path: Schema.String,
  findings: Schema.Array(Schema.String),
})
/** A path and its findings; see {@link PathFindings}. */
export type PathFindings = typeof PathFindings.Type

/**
 * An implementer's row: the task at `taskPath` with its recorded digest,
 * and the paths present at open, prior work (ruling 3).
 */
export class TaskJustified extends Schema.TaggedClass<TaskJustified>()(
  "TaskJustified",
  {
    taskPath: Schema.String,
    taskSha256: Sha256,
    priorWork: Schema.Array(Schema.String),
  },
) {}

const correctionJustifiedClass = Schema.TaggedClass<CorrectionJustified>()

/**
 * A correction's row (round `round`): the review it corrected, its copy,
 * and each path it changed that an answered finding names (ruling 3).
 */
export class CorrectionJustified extends correctionJustifiedClass(
  "CorrectionJustified",
  {
    round: Schema.Int,
    reviewOpId: Schema.OptionFromOptionalKey(OpId),
    copy: CopyShown,
    paths: Schema.Array(PathFindings),
  },
) {}

/**
 * A logged change's row: its note, and each qualified finding id the note
 * names (ruling 3). Since dogfood-56, `settles` lists each finding the
 * change was logged as settling, in log order, the key absent with none.
 */
export class ChangeJustified extends Schema.TaggedClass<ChangeJustified>()(
  "ChangeJustified",
  {
    note: Schema.String,
    named: Schema.Array(Schema.String),
    settles: Schema.optionalKey(Schema.Array(ChangeSettles)),
  },
) {}

/** A back-up's justification is the owner's note. */
export class BackUpJustified extends Schema.TaggedClass<BackUpJustified>()(
  "BackUpJustified",
  { note: Schema.String },
) {}

/** A row nothing recorded justifies; the account is not incomplete for it. */
export class NotJustified extends Schema.TaggedClass<NotJustified>()(
  "NotJustified",
  {},
) {}

/** What justified one row; see the members. */
export const RowJustification = Schema.Union([
  TaskJustified,
  CorrectionJustified,
  ChangeJustified,
  BackUpJustified,
  NotJustified,
])
/** A row's justification; see {@link RowJustification}. */
export type RowJustification = typeof RowJustification.Type

const candidateUnreadableClass = Schema.TaggedClass<CandidateUnreadable>()

/**
 * The state directory could not be listed, or a candidate copy in it could
 * not be read, at `path`, for `detail` (ruling 1): the account is
 * incomplete.
 */
export class CandidateUnreadable extends candidateUnreadableClass(
  "CandidateUnreadable",
  { path: Schema.String, detail: Schema.String },
) {}

/**
 * One finding section of a copy that keeps the contract: its heading line
 * and the value of its `File:` line, the first line of its body that
 * begins `File: `, after any free text, when it has one.
 */
export interface CopySectionRead {
  readonly heading: string
  readonly fileLine: Option.Option<string>
}

/**
 * A copy that keeps the contract, as Format reads it: its finding sections
 * in file order, and its owner's notes verbatim, without the empty lines
 * around them.
 */
export interface CopyReading {
  readonly sections: ReadonlyArray<CopySectionRead>
  readonly notes: Option.Option<string>
}
