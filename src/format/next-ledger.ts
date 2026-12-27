// The finding ledger's lines of `next`'s text after the awaited review's
// own (dogfood-54): each entry of another review that still needs
// something (owner ruling 1, Domain's `stillNeeded`), and each review whose
// findings cannot be known, in the ledger's order; then a line for each
// problem of the ledger's scan, with its path and reason (ruling 8); then
// the count of every disposition, as `tl account` ends its section, when
// the ledger has an entry. No command is printed beside a finding (owner
// ruling 3). Values are printed as they are: `renderNext` escapes each
// line once (ruling 10).
import { Array as Arr, Option, Schema, String as Str } from "effect"
import type { CandidateUnreadable } from "../domain/account-justification.ts"
import {
  type LedgerEntry,
  LedgerFinding,
  type LedgerUnreadable,
} from "../domain/account-ledger.ts"
import {
  type FindingLedgerReport,
  stillNeeded,
} from "../domain/finding-ledger-report.ts"
import type { OpId } from "../domain/ids.ts"
import {
  dispositionWords,
  findingsUnreadable,
  ledgerCount,
} from "./account-ledger.ts"

/** What starts the line that counts the ledger's dispositions. */
export const ledgerCountLabel = "finding ledger"

/** What starts the line of a problem of the ledger's scan. */
export const problemLabel = "could not read"

/**
 * A finding's line: its qualified id, severity and disposition in the
 * account's words (owner ruling 2), as the awaited review's lines read.
 */
export const ledgerFindingText = (
  qualifiedId: string,
  severity: string,
  words: string,
): string => `finding ${qualifiedId} ${severity} ${words}`

/** An entry's finding line, with its disposition in the account's words. */
export const entryFindingText = (entry: LedgerFinding): string =>
  ledgerFindingText(
    entry.qualifiedId,
    entry.severity,
    dispositionWords(entry.disposition),
  )

/**
 * The ledger's lines after the awaited review's (see the module comment):
 * the entries of `ledger` that are no finding of review `awaited`, by
 * ruling 1's filter, then the problems, then the count.
 */
export const otherLedgerLines = (
  ledger: FindingLedgerReport,
  awaited: Option.Option<OpId>,
): ReadonlyArray<string> => [
  ...Arr.map(listedEntries(ledger, awaited), otherEntryText),
  ...Arr.map(ledger.problems, problemText),
  ...countLines(ledger.entries),
]

/** The findings of review `reviewOpId` among `entries`, in their order. */
export const findingsOfReview = (
  entries: ReadonlyArray<LedgerEntry>,
  reviewOpId: OpId,
): ReadonlyArray<LedgerFinding> =>
  Arr.filter(Arr.filter(entries, isFinding), isOfReview(reviewOpId))

/** Whether an entry is a finding. */
const isFinding = Schema.is(LedgerFinding)

/** Whether a finding is of review `reviewOpId`. */
const isOfReview =
  (reviewOpId: OpId) =>
  (finding: LedgerFinding): boolean =>
    finding.reviewOpId === reviewOpId

/** The entries listed after the awaited review's lines, in order. */
const listedEntries = (
  ledger: FindingLedgerReport,
  awaited: Option.Option<OpId>,
): ReadonlyArray<LedgerEntry> =>
  Arr.filter(ledger.entries, listedBeside(awaited))

/**
 * Whether `entry` is listed after the awaited review's lines: a review
 * unreadable always; a finding of another review that still needs
 * something; never a finding of review `awaited`, which has its own line.
 */
const listedBeside =
  (awaited: Option.Option<OpId>) =>
  (entry: LedgerEntry): boolean =>
    isFinding(entry) ? otherNeeded(awaited, entry) : true

/** Whether `finding` is of a review but `awaited` and still needed. */
const otherNeeded = (
  awaited: Option.Option<OpId>,
  finding: LedgerFinding,
): boolean =>
  !Option.contains(awaited, finding.reviewOpId) &&
  stillNeeded(finding.disposition)

/** One entry listed after the awaited review's lines. */
const otherEntryText = (entry: LedgerEntry): string =>
  isFinding(entry) ? entryFindingText(entry) : unreadableText(entry)

/** A review whose findings cannot be known, with the reason. */
const unreadableText = (unreadable: LedgerUnreadable): string =>
  Str.ReducerConcat.combineAll([
    `review ${unreadable.reviewOpId}: `,
    `${findingsUnreadable}: ${unreadable.reason}`,
  ])

/** A problem of the ledger's scan, with its path and reason. */
const problemText = (problem: CandidateUnreadable): string =>
  `${problemLabel} ${problem.path}: ${problem.detail}`

/** The count line, when the ledger has an entry. */
const countLines = (
  entries: ReadonlyArray<LedgerEntry>,
): ReadonlyArray<string> =>
  Arr.isReadonlyArrayEmpty(entries)
    ? Arr.empty()
    : [`${ledgerCountLabel}: ${ledgerCount(entries)}`]
