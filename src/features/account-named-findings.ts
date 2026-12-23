// The findings a logged change names that no correction's contract copy
// shows (dogfood-40b2 ruling 3; review mxnbusg2-bevhyn F4): a finding the
// session's reviews recorded, or a stopped review's handoff reported, that
// a change's note names by qualified id, answered by no copy the contract
// reads (a change addressed it, say, and the owner overruled it). Each is
// shown with its recorded severity and path, its overrule and ruling, and
// the changes naming it, so the change stands beside its finding. A
// finding a contract copy shows is shown there instead. Pure and total.
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  ContractCopy,
  type CopyShown,
  CorrectionJustified,
  type RowJustification,
  type ShownFinding,
} from "../domain/account-justification.ts"
import { FindingsRecorded } from "../domain/events.ts"
import type { Finding } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { type FindingRecords, shownFinding } from "./account-finding-shown.ts"
import type { Answerable, CorrectionRead } from "./account-known.ts"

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

/** Whether a change names `finding` and no contract copy shows it. */
const isUnshownNamed =
  (shownIds: ReadonlyArray<string>) =>
  (finding: ShownFinding): boolean =>
    Arr.isReadonlyArrayNonEmpty(finding.namedBy) &&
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
