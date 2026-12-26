// What the finding ledger's property must see over its fixed run
// (dogfood-53, fact 9): a finding listed whose review reported after a
// retry, a finding listed as superseded, the task review in the log, a
// review whose several findings are listed in an order not sorted by id,
// and a finding listed that a stopped review's marked handoff reported.
import { Array as Arr, Order, Schema } from "effect"
import { LedgerSuperseded } from "../../src/domain/account-ledger.ts"
import {
  ReportRecorded,
  StepRetried,
  TaskReviewRecorded,
} from "../../src/domain/events.ts"
import { findingsOf, type LedgerRun } from "./finding-ledger-oracle.ts"

/** Whether the history holds the task review. */
export const holdsTaskReview = (ledgered: LedgerRun): boolean =>
  ledgered.events.some(Schema.is(TaskReviewRecorded))

/** Whether a finding is listed whose review reported after a retry. */
export const findingAfterRetry = (ledgered: LedgerRun): boolean => {
  const retried = ledgered.events.findIndex(Schema.is(StepRetried))
  if (retried < 0) return false
  const later = new Set(
    ledgered.events
      .slice(retried)
      .filter(Schema.is(ReportRecorded))
      .map((report) => report.opId),
  )
  return findingsOf(ledgered.entries).some((finding) =>
    later.has(finding.reviewOpId),
  )
}

/** Whether a finding is listed as superseded. */
export const listsSuperseded = (ledgered: LedgerRun): boolean =>
  findingsOf(ledgered.entries).some((finding) =>
    Schema.is(LedgerSuperseded)(finding.disposition),
  )

/** Whether a review's findings are listed, several, not sorted by id. */
export const listsUnsortedReview = (ledgered: LedgerRun): boolean => {
  const byReview = new Map<string, Array<string>>()
  for (const finding of findingsOf(ledgered.entries)) {
    const ids = byReview.get(finding.reviewOpId) ?? []
    byReview.set(finding.reviewOpId, [...ids, finding.findingId])
  }
  return [...byReview.values()].some(
    (ids) => ids.length > 1 && ids.join() !== sortedIds(ids).join(),
  )
}

/** `ids` sorted. */
const sortedIds = (ids: ReadonlyArray<string>) => Arr.sort(ids, Order.String)

/** Whether a finding is listed that a marked handoff reported. */
export const listsMarkedHandoff = (ledgered: LedgerRun): boolean =>
  findingsOf(ledgered.entries).some(
    (finding) => ledgered.handoffs.get(finding.reviewOpId)?.marked === true,
  )
