// The finding ledger as `status` and `next` show it (dogfood-54): the open
// session's entries, as `tl account`'s section "Findings" holds them
// (dogfood-53), and each findings copy and state directory the ledger's
// own scan could not read, with its path and reason (ruling 8), which the
// account names in its justification instead. `status` and `next --json`
// carry it whole (ruling 6); the text of `next` lists only the findings
// that still need something (ruling 1). Nothing here decides a command
// (ruling 5).
import { Array as Arr, Effect, Option, Schema } from "effect"
import { CandidateUnreadable } from "./account-justification.ts"
import {
  type FindingDisposition,
  LedgerAnsweredReviewed,
  LedgerEntry,
  type LedgerFinding,
  LedgerOverruled,
  LedgerSettled,
} from "./account-ledger.ts"

/**
 * The open session's ledger: every entry, in the ledger's order, and each
 * problem of its scan of the state directory, in the order met; both
 * empty with no session open.
 */
export const FindingLedgerReport = Schema.Struct({
  entries: Schema.Array(LedgerEntry),
  problems: Schema.Array(CandidateUnreadable),
})
/** The open session's ledger; see {@link FindingLedgerReport}. */
export type FindingLedgerReport = typeof FindingLedgerReport.Type

/** The ledger with no entry and no problem. */
export const emptyFindingLedger = (): FindingLedgerReport => ({
  entries: Arr.empty(),
  problems: Arr.empty(),
})

/**
 * The ledger as `next`'s report holds it (ruling 6): empty when the report
 * is built without it, and empty when JSON without the key is decoded, so
 * a report saved before dogfood-54 still decodes.
 */
export const FindingLedgerField = FindingLedgerReport.pipe(
  Schema.withDecodingDefaultTypeKey(Effect.sync(emptyFindingLedger)),
  Schema.withConstructorDefault(Effect.sync(emptyFindingLedger)),
)

/**
 * `status`'s one new field (ruling 6), last in its report so no existing
 * field moves: the open session's finding ledger.
 */
export const findingLedgerFields = {
  /**
   * What became of every finding of the open session, as `tl account`
   * shows it, and what its scan could not read (dogfood-54); empty with no
   * session open.
   */
  findingLedger: FindingLedgerReport,
}

/**
 * Whether a finding with `disposition` still needs something, so the text
 * of `next` lists it when it is not of the awaited review (owner ruling
 * 1): answered but not reviewed, not attributable, superseded, or open.
 * Overruled findings, settled ones (dogfood-56 ruling 12) and those
 * answered and reviewed are only counted.
 */
export const stillNeeded = (disposition: FindingDisposition): boolean =>
  !isOverruled(disposition) &&
  !isSettled(disposition) &&
  !isAnsweredReviewed(disposition)

/**
 * Whether the text of `next` lists `finding` when it is not of the awaited
 * review (dogfood-56 ruling 12): it still needs something, or it has a
 * settlement awaiting a review.
 */
export const listedInNext = (finding: LedgerFinding): boolean =>
  stillNeeded(finding.disposition) || Option.isSome(finding.awaitingSettlement)

/** Whether a disposition is overruled. */
const isOverruled = Schema.is(LedgerOverruled)

/** Whether a disposition is settled. */
const isSettled = Schema.is(LedgerSettled)

/** Whether a disposition is answered and reviewed. */
const isAnsweredReviewed = Schema.is(LedgerAnsweredReviewed)
