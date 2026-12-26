// The set of findings `tl account`'s section "Findings" covers (dogfood-53,
// input domain; design 41a, "The set"): every review of the session that
// left a report, in the order of its first report, and its findings by the
// first case that applies. 1: the last `FindingsRecorded` of the review.
// 2: a usable outcome with no record (logs from before that event): the
// last json block of its handoff, the rule it was judged by (owner ruling
// R3). 3: an unusable outcome whose handoff holds the `Review incomplete:`
// marker: its one findings block, by today's decoder. 4: an unusable outcome
// whose handoff, read intact, holds no marker: nothing. A handoff that
// cannot be read at its digest, and in cases 2 and 3 a block that is absent
// or does not decode, makes the review unreadable (ruling 5). Task reviews
// leave no `ReportRecorded` and are never in the set. Pure and total.
import { Array as Arr, Option, Result, Schema } from "effect"
import { Finished, FindingsRecorded, ReportRecorded } from "../domain/events.ts"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { Roles } from "../domain/roles.ts"
import { usable } from "./step-outcome.ts"

/**
 * A review in the set: its operation, its last report, the findings its
 * last `FindingsRecorded` holds (none without one), and whether its first
 * `Finished` is usable for a reviewer (false with none).
 */
export interface LedgerReview {
  readonly opId: OpId
  readonly report: ReportRecorded
  readonly recorded: Option.Option<Findings>
  readonly usable: boolean
}

/**
 * A handoff read intact at its digest: whether it holds the marker
 * outside code and quotes, and its findings block decoded, or why it is
 * absent or does not decode, by today's decoder (`block`, one json block)
 * and by the one of before dogfood-39 (`lastBlock`, the last json block).
 */
export interface HandoffContent {
  readonly marked: boolean
  readonly block: Result.Result<Findings, string>
  readonly lastBlock: Result.Result<Findings, string>
}

/** A handoff's content, or why it cannot be read at its digest. */
export type HandoffRead = Result.Result<HandoffContent, string>

/**
 * A review and the read of its handoff: none when its findings were
 * recorded, so no handoff was read.
 */
export interface ReviewRead {
  readonly review: LedgerReview
  readonly handoff: Option.Option<HandoffRead>
}

/** The findings of a review in the set, or why they cannot be known. */
export type ReviewSet = Result.Result<Findings, string>

/** Review `reviewOpId` and its findings, or why they cannot be known. */
export interface ReviewFindings {
  readonly reviewOpId: OpId
  readonly set: ReviewSet
}

/** Why a review whose findings were not recorded has no handoff read. */
export const handoffNotRead = "its handoff was not read"

/**
 * Every review of `events` that left a report, in the order of its first
 * report (see the module comment).
 */
export const ledgerReviews = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<LedgerReview> => {
  const reports = Arr.filter(events, isReviewReport)
  return Arr.map(Arr.dedupeWith(reports, sameOp), (first) =>
    reviewIn(events, lastOf(reports, first)),
  )
}

/** Whether `review`'s findings come from its handoff: none was recorded. */
export const needsHandoff = (review: LedgerReview): boolean =>
  Option.isNone(review.recorded)

/**
 * The findings of a review read, by the first case that applies (see the
 * module comment), or why they cannot be known.
 */
export const reviewSetOf = (read: ReviewRead): ReviewSet =>
  Option.match(read.review.recorded, {
    onSome: (recorded) => Result.succeed(recorded),
    onNone: () =>
      Option.match(read.handoff, {
        onNone: () => Result.fail(handoffNotRead),
        onSome: (handoff) =>
          Result.flatMap(handoff, contentSet(read.review.usable)),
      }),
  })

/** A review read with its findings, or why they cannot be known. */
export const reviewFindingsOf = (read: ReviewRead): ReviewFindings => ({
  reviewOpId: read.review.opId,
  set: reviewSetOf(read),
})

/**
 * A handoff's findings: for a usable review, its last json block, the rule
 * it was judged by (case 2, owner ruling R3); for a marked one, its one
 * block (case 3); none for an unusable unmarked one (case 4).
 */
const contentSet =
  (isUsable: boolean) =>
  (content: HandoffContent): ReviewSet =>
    isUsable ? content.lastBlock : unusableSet(content)

/** An unusable review's findings: its block when marked, else none. */
const unusableSet = (content: HandoffContent): ReviewSet =>
  content.marked ? content.block : Result.succeed(Arr.empty())

/** Whether `event` is a reviewer's report. */
const isReviewReport = (event: ProjectEvent): event is ReportRecorded =>
  Schema.is(ReportRecorded)(event) && event.role === Roles.Reviewer

/** Whether two reports are of one operation. */
const sameOp = (one: ReportRecorded, other: ReportRecorded): boolean =>
  one.opId === other.opId

/** The last of `reports` of `first`'s operation; `first` when none later. */
const lastOf = (
  reports: ReadonlyArray<ReportRecorded>,
  first: ReportRecorded,
): ReportRecorded =>
  Option.getOrElse(
    Arr.findLast(reports, (report) => sameOp(report, first)),
    () => first,
  )

/** The review whose last report is `report`, as the set reads `events`. */
const reviewIn = (
  events: ReadonlyArray<ProjectEvent>,
  report: ReportRecorded,
): LedgerReview => ({
  opId: report.opId,
  report,
  recorded: Option.map(
    Arr.findLast(events, isFindingsOf(report.opId)),
    findingsOf,
  ),
  usable: Option.exists(
    Arr.findFirst(events, isFinishOf(report.opId)),
    (finish) => usable(Roles.Reviewer, finish.outcome),
  ),
})

/** Whether `event` records review `opId`'s findings. */
const isFindingsOf =
  (opId: OpId) =>
  (event: ProjectEvent): event is FindingsRecorded =>
    Schema.is(FindingsRecorded)(event) && event.reviewOpId === opId

/** A record's findings. */
const findingsOf = (recorded: FindingsRecorded): Findings => recorded.findings

/** Whether `event` is operation `opId`'s finish. */
const isFinishOf =
  (opId: OpId) =>
  (event: ProjectEvent): event is Finished =>
    Schema.is(Finished)(event) && event.opId === opId
