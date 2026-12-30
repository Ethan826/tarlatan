// The findings a logged change names that no correction's contract copy
// shows (dogfood-40b2 ruling 3; review mxnbusg2-bevhyn F4): a finding the
// session's reviews recorded, or a stopped review's handoff reported, that
// a change's note names by qualified id, or since dogfood-56 that a change
// settles (ruling 13), answered by no copy the contract reads (a change
// addressed it, say, and the owner overruled it). Each is shown with its
// recorded severity and path, its overrule and ruling, its settlements,
// and the changes naming it, so the change stands beside its finding. A
// finding a contract copy shows is shown there instead. A settled finding
// that only a review's handoff reports, which the ledger reads and no
// correction does, is added once the ledger has read it
// (`withLedgerSettled`; review my7pzfyl-g3mm42 F1). Pure and total.
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  ContractCopy,
  type CopyShown,
  CorrectionJustified,
  type RowJustification,
  type ShownFinding,
} from "../domain/account-justification.ts"
import type { Account } from "../domain/account.ts"
import { FindingsRecorded } from "../domain/events.ts"
import type { Finding } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import {
  type FindingRecords,
  findingRecordsOf,
  shownFinding,
} from "./account-finding-shown.ts"
import type { Answerable, CorrectionRead } from "./account-known.ts"
import { accountWith } from "./account-rebuilt.ts"
import type { SessionSpan } from "./account-session.ts"
import { type ReviewRead, reviewSetOf } from "./finding-ledger-set.ts"
import { spanSettlements } from "./span-settlements.ts"

/** A finding and the review that recorded or reported it. */
interface ReviewFinding {
  readonly reviewOpId: OpId
  readonly finding: Finding
}

/**
 * Each finding a logged change names that no contract copy among
 * `justifications` shows, once, in the order the reviews' last records
 * and then the stopped reviews' handoffs give them.
 */
export const namedFindings = (
  records: FindingRecords,
  events: ReadonlyArray<ProjectEvent>,
  reads: ReadonlyArray<CorrectionRead>,
  justifications: ReadonlyArray<RowJustification>,
): ReadonlyArray<ShownFinding> =>
  Arr.dedupeWith(
    Arr.filter(
      Arr.map(reviewFindings(events, reads), shownOf(records)),
      isUnshownNamed(Arr.flatMap(justifications, contractIds)),
    ),
    sameId,
  )

/**
 * `account` with, after the named findings it has, each finding that the
 * ledger read for `span` from `reviews`, that has a settlement, and that
 * neither a contract copy nor a named finding shows, once, in the order
 * read (ruling 13; review my7pzfyl-g3mm42 F1). A finding the ledger could
 * not read is added nowhere: its change's row still shows the settlement.
 */
export const withLedgerSettled = (
  account: Account,
  span: SessionSpan,
  reviews: ReadonlyArray<ReviewRead>,
): Account => {
  const events = Arr.map(span.events, (entry) => entry.event)
  const records = findingRecordsOf(events, spanSettlements(span))
  const shown = [
    ...Arr.flatMap(
      [...account.justifications, ...account.unchangedCorrections],
      contractIds,
    ),
    ...Arr.map(account.namedFindings, idOf),
  ]
  const added = Arr.filter(
    Arr.map(Arr.flatMap(reviews, readFindings), shownOf(records)),
    (finding) => isSettledShown(finding) && !Arr.contains(shown, idOf(finding)),
  )
  return accountWith(account, {
    namedFindings: [...account.namedFindings, ...Arr.dedupeWith(added, sameId)],
  })
}

/** The findings the ledger read for one review; none when unreadable. */
const readFindings = (read: ReviewRead): ReadonlyArray<ReviewFinding> =>
  Arr.map(
    Result.getOrElse(reviewSetOf(read), () => Arr.empty()),
    (finding) => ({ reviewOpId: read.review.opId, finding }),
  )

/** Whether a shown finding has a settlement (dogfood-56). */
const isSettledShown = (finding: ShownFinding): boolean =>
  Option.isSome(Option.fromUndefinedOr(finding.settlements))

/**
 * Every finding of the session's reviews: each review's recorded ones,
 * the last record first, then those each stopped review's handoff reported.
 */
const reviewFindings = (
  events: ReadonlyArray<ProjectEvent>,
  reads: ReadonlyArray<CorrectionRead>,
): ReadonlyArray<ReviewFinding> => [
  ...Arr.flatMap(
    Arr.reverse(Arr.filter(events, Schema.is(FindingsRecorded))),
    recordedFindings,
  ),
  ...Arr.flatMap(reads, reportedFindings),
]

/** A record's findings, each with its review. */
const recordedFindings = (
  recorded: FindingsRecorded,
): ReadonlyArray<ReviewFinding> =>
  Arr.map(recorded.findings, (finding) => ({
    reviewOpId: recorded.reviewOpId,
    finding,
  }))

/** The findings a correction could answer, when they were read. */
const reportedFindings = (read: CorrectionRead): ReadonlyArray<ReviewFinding> =>
  Arr.flatMap(
    Option.toArray(Option.flatMap(read.answerable, Result.getSuccess)),
    answerableFindings,
  )

/** Answerable findings, each with its review. */
const answerableFindings = (
  answerable: Answerable,
): ReadonlyArray<ReviewFinding> =>
  Arr.map(answerable.findings, (headed) => ({
    reviewOpId: answerable.reviewOpId,
    finding: headed.finding,
  }))

/** A finding as shown with no copy: neither answered nor left out. */
const shownOf =
  (records: FindingRecords) =>
  (each: ReviewFinding): ShownFinding =>
    shownFinding(
      records,
      each.reviewOpId,
      each.finding,
      Option.none(),
      Option.none(),
    )

/**
 * Whether a change names `finding` or, since dogfood-56 (ruling 13), has a
 * settlement of it, and no contract copy shows it.
 */
const isUnshownNamed =
  (shownIds: ReadonlyArray<string>) =>
  (finding: ShownFinding): boolean =>
    (Arr.isReadonlyArrayNonEmpty(finding.namedBy) || isSettledShown(finding)) &&
    !Arr.contains(shownIds, finding.qualifiedId)

/** The qualified ids a contract copy shows, answered or left out. */
const contractIds = (justification: RowJustification): ReadonlyArray<string> =>
  Arr.map(contractFindings(justification), idOf)

/** The findings a correction's contract copy shows; none for any other. */
const contractFindings = (
  justification: RowJustification,
): ReadonlyArray<ShownFinding> =>
  Schema.is(CorrectionJustified)(justification)
    ? copyFindings(justification.copy)
    : Arr.empty()

/** The findings a contract copy shows; none for any other copy. */
const copyFindings = (copy: CopyShown): ReadonlyArray<ShownFinding> =>
  Schema.is(ContractCopy)(copy)
    ? [...copy.answered, ...copy.leftOut]
    : Arr.empty()

/** A shown finding's qualified id. */
const idOf = (finding: ShownFinding): string => finding.qualifiedId

/** Whether two shown findings are the same finding. */
const sameId = (one: ShownFinding, other: ShownFinding): boolean =>
  one.qualifiedId === other.qualifiedId
