// What the log says of each correction `tl account` shows (dogfood-40b2
// rulings 1 and 2): the `HandoffApproved` of its own batch I, the event
// right before its `Intended`, which names the review it corrects and the
// digest of the findings copy it received; that review's recorded findings,
// when it was usable; and that review's report, whose handoff holds the
// findings of a review its reviewer stopped. Program reads the files these
// name. Pure and total.
import { Array as Arr, Option, Schema } from "effect"
import { AccountRowKinds } from "../domain/account-vocabularies.ts"
import {
  AccountLink,
  type AccountRow,
  AtEvent,
  type Unsupported,
} from "../domain/account.ts"
import {
  FindingsRecorded,
  HandoffApproved,
  Intended,
  type LogPosition,
  ReportRecorded,
} from "../domain/events.ts"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { Roles } from "../domain/roles.ts"
import type { SessionSpan } from "./account-session.ts"

/**
 * One correction row's record: its operation and round, its approval (none
 * when the event before its intent is not a correction's approval), the
 * findings its review recorded (none for a review that recorded none) and
 * its review's report (none when none was recorded).
 */
export interface CorrectionNeed {
  readonly opId: OpId
  readonly round: number
  readonly approval: Option.Option<HandoffApproved>
  readonly recorded: Option.Option<Findings>
  readonly report: Option.Option<ReportRecorded>
}

/** The round of a correction row whose round is somehow not recorded. */
const unknownRound = 0

/** The record of each correction among `rows`, in row order. */
export const correctionNeeds = (
  span: SessionSpan,
  rows: ReadonlyArray<AccountRow>,
): ReadonlyArray<CorrectionNeed> =>
  Arr.getSomes(Arr.map(rows, needOf(Arr.map(span.events, eventOf))))

/**
 * The record of every correction launched in `span`, in the order of its
 * `Intended`, in the round that records (dogfood-53): the finding ledger
 * covers the whole span, also where the walk stops earlier.
 */
export const spanCorrectionNeeds = (
  span: SessionSpan,
): ReadonlyArray<CorrectionNeed> => {
  const events = Arr.map(span.events, eventOf)
  return Arr.map(Arr.filter(events, isCorrectorIntent), (intended) =>
    needFor(events, intended.step.round)(intended.opId),
  )
}

/** Whether `event` is a corrector's intent. */
const isCorrectorIntent = (event: ProjectEvent): event is Intended =>
  Schema.is(Intended)(event) && event.step.role === Roles.Corrector

/**
 * The walk's `rows` the account reached: every one before the event its
 * read stopped at, or all when no read stopped it. A correction among them
 * that changed no path has no row but is still justified (review
 * mxnbusg2-bevhyn F3).
 */
export const reachedRows = (
  rows: ReadonlyArray<AccountRow>,
  stop: Option.Option<Unsupported>,
): ReadonlyArray<AccountRow> =>
  Option.match(Option.flatMap(stop, stoppedAt), {
    onNone: () => rows,
    onSome: (position) => Arr.filter(rows, (row) => row.position < position),
  })

/** The position of the event a stop is at; none at the self-check. */
const stoppedAt = (stop: Unsupported): Option.Option<LogPosition> =>
  Schema.is(AtEvent)(stop.where)
    ? Option.some(stop.where.position)
    : Option.none()

/** The review a correction's approval names, if it has one. */
export const reviewOf = (need: CorrectionNeed): Option.Option<OpId> =>
  Option.map(need.approval, fromOf)

/** The record of `row` when it is a correction's link. */
const needOf =
  (events: ReadonlyArray<ProjectEvent>) =>
  (row: AccountRow): Option.Option<CorrectionNeed> =>
    Schema.is(AccountLink)(row) && row.kind === AccountRowKinds.Correction
      ? Option.map(row.opId, needFor(events, roundOf(row)))
      : Option.none()

/** The record of correction `opId`, in round `round`. */
const needFor =
  (events: ReadonlyArray<ProjectEvent>, round: number) =>
  (opId: OpId): CorrectionNeed => {
    const approval = approvalOf(events, opId)
    const review = Option.map(approval, fromOf)
    return {
      opId,
      round,
      approval,
      recorded: Option.flatMap(review, recordedOf(events)),
      report: Option.flatMap(review, reportOf(events)),
    }
  }

/** A correction link's round. */
const roundOf = (link: AccountLink): number =>
  Option.getOrElse(link.round, () => unknownRound)

/** A logged event's event. */
const eventOf = (entry: { readonly event: ProjectEvent }): ProjectEvent =>
  entry.event

/** The attempt an approval hands on from: the review corrected. */
const fromOf = (approval: HandoffApproved): OpId => approval.fromOpId

/**
 * The approval of correction `opId`'s own batch I: the event right before
 * its `Intended`, when it is an approval handed on to a corrector.
 */
const approvalOf = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): Option.Option<HandoffApproved> =>
  Option.filter(
    Option.flatMap(
      Arr.findFirstIndex(events, isIntentOf(opId)),
      eventBefore(events),
    ),
    isCorrectorApproval,
  )

/** Whether `event` is operation `opId`'s intent. */
const isIntentOf =
  (opId: OpId) =>
  (event: ProjectEvent): boolean =>
    Schema.is(Intended)(event) && event.opId === opId

/** The event before the one at `index`, if any. */
const eventBefore =
  (events: ReadonlyArray<ProjectEvent>) =>
  (index: number): Option.Option<ProjectEvent> =>
    Arr.get(events, index - 1)

/** Whether `event` approves a handoff to a corrector. */
const isCorrectorApproval = (event: ProjectEvent): event is HandoffApproved =>
  Schema.is(HandoffApproved)(event) && event.toRole === Roles.Corrector

/** The findings review `reviewOpId` recorded last, if it recorded any. */
const recordedOf =
  (events: ReadonlyArray<ProjectEvent>) =>
  (reviewOpId: OpId): Option.Option<Findings> =>
    Option.map(Arr.findLast(events, isFindingsOf(reviewOpId)), findingsOf)

/** A record's findings. */
const findingsOf = (recorded: FindingsRecorded): Findings => recorded.findings

/** Whether `event` records review `reviewOpId`'s findings. */
const isFindingsOf =
  (reviewOpId: OpId) =>
  (event: ProjectEvent): event is FindingsRecorded =>
    Schema.is(FindingsRecorded)(event) && event.reviewOpId === reviewOpId

/** The report review `reviewOpId` recorded last, if it recorded one. */
const reportOf =
  (events: ReadonlyArray<ProjectEvent>) =>
  (reviewOpId: OpId): Option.Option<ReportRecorded> =>
    Arr.findLast(events, isReportOf(reviewOpId))

/** Whether `event` is review `reviewOpId`'s report. */
const isReportOf =
  (reviewOpId: OpId) =>
  (event: ProjectEvent): event is ReportRecorded =>
    Schema.is(ReportRecorded)(event) && event.opId === reviewOpId
