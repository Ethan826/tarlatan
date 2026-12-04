// Validated identifiers (design "Architecture (S9)": TrancheId, OpId,
// Revision, WaiverId). Every value that exists is valid by construction.
//
// Guess to confirm: the design names these identifiers but not their shape.
import { Schema } from "effect"

// A short slug: letters, digits, dot, underscore and hyphen, 1 to 64
// characters, the first a letter or digit. Safe in file names, log lines
// and CLI arguments.
const slug = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
)

/**
 * Identifies a tranche of work. A slug of 1 to 64 characters (guess to
 * confirm).
 */
export const TrancheId = slug.pipe(Schema.brand("TrancheId"))
/** A tranche id; see {@link TrancheId}. */
export type TrancheId = typeof TrancheId.Type

/**
 * Identifies one operation. A slug of 1 to 64 characters (guess to confirm).
 */
export const OpId = slug.pipe(Schema.brand("OpId"))
/** An operation id; see {@link OpId}. */
export type OpId = typeof OpId.Type

/** Identifies a waiver. A slug of 1 to 64 characters (guess to confirm). */
export const WaiverId = slug.pipe(Schema.brand("WaiverId"))
/** A waiver id; see {@link WaiverId}. */
export type WaiverId = typeof WaiverId.Type

/**
 * A git object id in lowercase hexadecimal: 40 digits (SHA-1) or 64
 * digits (SHA-256).
 */
export const Revision = Schema.String.check(
  Schema.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/),
).pipe(Schema.brand("Revision"))
/** A git object id; see {@link Revision}. */
export type Revision = typeof Revision.Type

const positiveInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

/**
 * A ledger sequence number, starting at 1 (design "Where the ledger
 * lives"). It is assigned inside the ledger's write transaction, so seq
 * order is commit order across every table.
 */
export const LedgerSeq = positiveInt.pipe(Schema.brand("LedgerSeq"))
/** A ledger sequence number; see {@link LedgerSeq}. */
export type LedgerSeq = typeof LedgerSeq.Type

/**
 * Numbers the periods of one provider window, starting at 1 (design "Periods").
 */
export const PeriodSeq = positiveInt.pipe(Schema.brand("PeriodSeq"))
/** A period number; see {@link PeriodSeq}. */
export type PeriodSeq = typeof PeriodSeq.Type

/** Identifies a grant. A slug of 1 to 64 characters (guess to confirm). */
export const GrantId = slug.pipe(Schema.brand("GrantId"))
/** A grant id; see {@link GrantId}. */
export type GrantId = typeof GrantId.Type

/**
 * Identifies one owner ruling of an assisted session (v0.2.0 design,
 * "Commands and events"): `R` followed by a positive decimal integer
 * with no leading zero, so `R1`, `R2`, ... in session order. The number
 * counts every `RulingAdded` of the session, the rulings an `overrule`
 * adds included.
 */
export const RulingId = Schema.String.check(
  Schema.isPattern(/^R[1-9][0-9]*$/),
).pipe(Schema.brand("RulingId"))
/** A ruling id; see {@link RulingId}. */
export type RulingId = typeof RulingId.Type

/**
 * Identifies one project (one target repository and its event log) in the
 * shared ledger. A slug, like the other identifiers.
 */
export const ProjectId = slug.pipe(Schema.brand("ProjectId"))
/** A project identifier; see {@link ProjectId}. */
export type ProjectId = typeof ProjectId.Type

/**
 * A Codex thread id as `thread.started.thread_id` carries it (dogfood-9
 * owner ruling 7): a whole UUID in lower-case hexadecimal, five groups of
 * 8, 4, 4, 4 and 12 digits joined by hyphens, such as
 * `01a212e5-5268-75a3-a85b-dfc74e647ccd`. Nothing else is accepted, so no
 * id from the stream can carry a path separator, a dot or a glob into the
 * rollout's file name, and no fragment of an id, such as its last group
 * `dfc74e647ccd`, can select another thread's rollout, whose name ends in
 * that fragment (review D9-REVIEW-12).
 */
export const ThreadId = Schema.String.check(
  Schema.isPattern(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  ),
).pipe(Schema.brand("ThreadId"))
/** A Codex thread id; see {@link ThreadId}. */
export type ThreadId = typeof ThreadId.Type

/**
 * Identifies one task ruling (dogfood-18 owner ruling 1; design "The
 * commands"): `T` followed by a positive decimal integer with no leading
 * zero, so `T1`, `T2`, ... per task path. The number counts every
 * `TaskRulingAdded` of the path, superseded ones included, so it never
 * names a session's ruling, whose ids start with `R`.
 */
export const TaskRulingId = Schema.String.check(
  Schema.isPattern(/^T[1-9][0-9]*$/),
).pipe(Schema.brand("TaskRulingId"))
/** A task ruling id; see {@link TaskRulingId}. */
export type TaskRulingId = typeof TaskRulingId.Type
