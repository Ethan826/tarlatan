// What became of every finding of a session (dogfood-53; design 41a,
// "Dispositions"): one pure, total function from the session's events, its
// line at the end of the span and the reads, written so that `status` and
// `next` can use it later (ruling 3). It decides nothing: no command rule
// reads it. Each review of the set (finding-ledger-set.ts), in the order
// of its first report, gives its findings in the reviewer's order, each
// with the first disposition that applies (ruling 1): overruled; settled,
// when a settlement of it is in force (dogfood-56 ruling 10); answered
// by a usable correction on the current line, and reviewed when a usable
// review stands after that correction on the line, the first such being
// cited; not attributable when such a correction followed the review with
// a copy that is missing or free-form; superseded when the review is off
// the current line; else open. A review whose findings cannot be known
// gives one unreadable entry in its place (ruling 5). A record listing
// one id twice gives a row for each, each with the disposition of that id.
import { Array as Arr, Option, Result } from "effect"
import type {
  OverruleShown,
  ShownFinding,
} from "../domain/account-justification.ts"
import {
  type CitedCorrection,
  type FindingDisposition,
  LedgerAnsweredNotReviewed,
  LedgerAnsweredReviewed,
  type LedgerEntry,
  LedgerFinding,
  LedgerNotAttributable,
  LedgerOpen,
  LedgerOverruled,
  LedgerSuperseded,
  LedgerUnreadable,
} from "../domain/account-ledger.ts"
import type { Finding } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { FindingRecords } from "./account-finding-shown.ts"
import { findingRecordsOf, shownFinding } from "./account-finding-shown.ts"
import type { CorrectionRead } from "./account-known.ts"
import { type ReviewRead, reviewSetOf } from "./finding-ledger-set.ts"
import {
  lastAwaiting,
  settledOf,
  settlementsOfFinding,
} from "./finding-ledger-settled.ts"
import type { SettlementShown } from "../domain/settlement-events.ts"
import { type LineAnswer, lineAnswers } from "./finding-ledger-line.ts"
import type { SessionLine } from "./session-line-model.ts"
import { onCurrentLine } from "./session-line-walk.ts"

/**
 * What the ledger is built from: the session's events, its line at the
 * end of its span, each review of the set with its handoff's read, and
 * the read of each correction whose review has findings.
 */
export interface LedgerInput {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly line: SessionLine
  readonly reviews: ReadonlyArray<ReviewRead>
  readonly corrections: ReadonlyArray<CorrectionRead>
  /** The session's settlements with their states (dogfood-56). */
  readonly settlements: ReadonlyArray<SettlementShown>
}

/** What a finding's disposition is judged with. */
interface LedgerContext {
  readonly records: FindingRecords
  readonly isCurrent: (opId: OpId) => boolean
  readonly answers: ReadonlyArray<LineAnswer>
}

/** Every finding with its disposition (see the module comment). */
export const findingLedger = (
  input: LedgerInput,
): ReadonlyArray<LedgerEntry> => {
  const records = findingRecordsOf(input.events, input.settlements)
  const context: LedgerContext = {
    records,
    isCurrent: onCurrentLine(input.line),
    answers: lineAnswers(input.line, input.corrections, records),
  }
  return Arr.flatMap(input.reviews, entriesOf(context))
}

/** A review's entries: its findings, or one entry naming why not. */
const entriesOf =
  (context: LedgerContext) =>
  (read: ReviewRead): ReadonlyArray<LedgerEntry> =>
    Result.match(reviewSetOf(read), {
      onFailure: (reason) => [
        new LedgerUnreadable({ reviewOpId: read.review.opId, reason }),
      ],
      onSuccess: (findings) =>
        Arr.map(findings, ledgerFinding(context, read.review.opId)),
    })

/** A finding of review `reviewOpId` with its disposition. */
const ledgerFinding =
  (context: LedgerContext, reviewOpId: OpId) =>
  (finding: Finding): LedgerFinding => {
    const shown = shownFinding(
      context.records,
      reviewOpId,
      finding,
      Option.none(),
      Option.none(),
    )
    const settlements = settlementsOfFinding(
      context.records.settlements,
      reviewOpId,
      finding.id,
    )
    return new LedgerFinding({
      qualifiedId: shown.qualifiedId,
      reviewOpId,
      findingId: finding.id,
      severity: finding.severity,
      path: shown.path,
      disposition: dispositionOf(context, reviewOpId, shown, settlements),
      awaitingSettlement: Option.isSome(shown.overruled)
        ? Option.none()
        : lastAwaiting(settlements),
    })
  }

/**
 * The first disposition that applies (ruling 1; dogfood-56 ruling 10,
 * settled right after overruled); open when none does.
 */
const dispositionOf = (
  context: LedgerContext,
  reviewOpId: OpId,
  shown: ShownFinding,
  settlements: ReadonlyArray<SettlementShown>,
): FindingDisposition =>
  Option.getOrElse(
    Option.firstSomeOf<FindingDisposition>([
      Option.map(shown.overruled, overruledBy),
      settledOf(settlements),
      answeredOf(context.answers, reviewOpId, shown.qualifiedId),
      unattributedOf(context.answers, reviewOpId),
      supersededOf(context, reviewOpId),
    ]),
    () => new LedgerOpen(),
  )

/** Overruled, as `overrule` says. */
const overruledBy = (overrule: OverruleShown): FindingDisposition =>
  new LedgerOverruled({ overrule })

/**
 * Answered: the first usable correction on the current line whose copy
 * answered the finding, reviewed when a usable review stands after it.
 */
const answeredOf = (
  answers: ReadonlyArray<LineAnswer>,
  reviewOpId: OpId,
  qualifiedId: string,
): Option.Option<FindingDisposition> =>
  Option.map(
    Arr.findFirst(
      answers,
      (answer) =>
        answer.reviewOpId === reviewOpId &&
        Option.exists(answer.answered, (ids) => Arr.contains(ids, qualifiedId)),
    ),
    answeredBy,
  )

/** Answered by `answer`'s correction, reviewed or not. */
const answeredBy = (answer: LineAnswer): FindingDisposition =>
  Option.match(answer.seenBy, {
    onNone: () => new LedgerAnsweredNotReviewed({ correction: answer.cited }),
    onSome: (seen) =>
      new LedgerAnsweredReviewed({
        correction: answer.cited,
        reviewOpId: seen,
      }),
  })

/**
 * Not attributable: a usable correction on the current line followed the
 * review, with a copy that says nothing of which findings it answered.
 */
const unattributedOf = (
  answers: ReadonlyArray<LineAnswer>,
  reviewOpId: OpId,
): Option.Option<FindingDisposition> =>
  Option.map(
    Arr.findFirst(
      answers,
      (answer) =>
        answer.reviewOpId === reviewOpId && Option.isNone(answer.answered),
    ),
    (answer) => notAttributable(answer.cited),
  )

/** Not attributable to `cited`. */
const notAttributable = (cited: CitedCorrection): FindingDisposition =>
  new LedgerNotAttributable({ correction: cited })

/** Superseded: the review is not on the current line. */
const supersededOf = (
  context: LedgerContext,
  reviewOpId: OpId,
): Option.Option<FindingDisposition> =>
  context.isCurrent(reviewOpId)
    ? Option.none()
    : Option.some(new LedgerSuperseded())
