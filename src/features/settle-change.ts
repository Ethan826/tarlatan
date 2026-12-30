// The checks `tl change --settles` makes of each finding it names
// (dogfood-56 rulings 3 and 7) and the events it appends for them. Step 2,
// from the open session's ledger read under the lock: the refusals of an
// overrule elsewhere, then a finding that names no file, then an id the
// ledger lists more than once. Step 4, once the snapshot is taken and before
// it is kept: no path of the change is or lies under the path the finding
// names, then the change's `to` is the tree handed to the review that
// raised it. Each step gives one refusal, the first of the first finding
// refused, in the order given. Pure and total; Program reads and appends.
import { Array as Arr, Option, Schema } from "effect"
import { type LedgerEntry, LedgerFinding } from "../domain/account-ledger.ts"
import type { ChangeNote, PathChange } from "../domain/change-events.ts"
import type { ChangeRecorded } from "../domain/events.ts"
import type { Finding, Findings } from "../domain/findings.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { FindingSettled } from "../domain/settlement-events.ts"
import type { SettledFinding } from "../domain/task-rulings.ts"
import { namesPath } from "./account-finding-shown.ts"
import type { SessionSpan } from "./account-session.ts"
import type { Refusal } from "./command-refusals.ts"
import {
  ChangeMissesFinding,
  ChangeRestoresRaised,
  FindingListedTwice,
  FindingNamesNoFile,
} from "./command-refusals-settle.ts"
import { spanLine } from "./finding-ledger-line.ts"
import { ownSpan } from "./finding-ledger-session.ts"
import { elsewhereRefusals } from "./overrule-kind.ts"
import { attemptOf } from "./session-line-model.ts"

/**
 * What the ledger lists for the reviews `--settles` names: their entries
 * and their findings as read, with their summaries.
 */
export interface SettleLedger {
  readonly entries: ReadonlyArray<LedgerEntry>
  readonly findings: ReadonlyArray<ReviewFindingsRead>
}

/** One review's findings as the ledger read them, with their summaries. */
export interface ReviewFindingsRead {
  readonly reviewOpId: OpId
  readonly findings: Findings
}

/** The change step 4 judges: its paths and the tree it was logged to. */
export interface SettlingChange {
  readonly paths: ReadonlyArray<PathChange>
  readonly to: Revision
}

/**
 * Step 2's refusal, if any: the first refusal of the first finding among
 * `settles` that `ledger` refuses (see the module comment).
 */
export const settleLedgerRefusals = (
  ledger: SettleLedger,
  settles: ReadonlyArray<SettledFinding>,
): ReadonlyArray<Refusal> =>
  firstRefusal(settles, (settled) => listedRefusals(ledger, settled))

/**
 * Step 4's refusal, if any, for the change from the current tree to `to`
 * with `paths`: the first refusal of the first finding among `settles`
 * whose path no changed path matches, or that `to` restores to the tree it
 * was raised against, when the log of `span` has that tree.
 */
export const settleChangeRefusals = (
  ledger: SettleLedger,
  span: SessionSpan,
  settles: ReadonlyArray<SettledFinding>,
  change: SettlingChange,
): ReadonlyArray<Refusal> =>
  firstRefusal(settles, (settled) =>
    changeRefusals(ledger, span, settled, change),
  )

/**
 * The `FindingSettled` of each of `settles` for `change`, in the order
 * given, each with `evidence` and the finding's summary as the ledger read
 * it; a finding with no summary read gives none, which step 2 refuses
 * before this is asked.
 */
export const settledEvents = (
  ledger: SettleLedger,
  settles: ReadonlyArray<SettledFinding>,
  change: ChangeRecorded,
  evidence: ChangeNote,
): ReadonlyArray<FindingSettled> =>
  Arr.getSomes(
    Arr.map(settles, (settled) =>
      Option.map(
        summaryOf(ledger, settled),
        (summary) =>
          new FindingSettled({
            sessionId: change.sessionId,
            reviewOpId: settled.reviewOpId,
            findingId: settled.findingId,
            changeOpId: change.opId,
            evidence,
            summary,
          }),
      ),
    ),
  )

/** The first refusal `judge` gives a finding of `settles`, in order. */
const firstRefusal = (
  settles: ReadonlyArray<SettledFinding>,
  judge: (settled: SettledFinding) => ReadonlyArray<Refusal>,
): ReadonlyArray<Refusal> =>
  Option.match(
    Arr.findFirst(settles, (settled) => Arr.head(judge(settled))),
    { onNone: () => Arr.empty(), onSome: (refusal) => [refusal] },
  )

/**
 * Step 2 for one finding: an overrule elsewhere's refusals, then no file,
 * then listed more than once.
 */
const listedRefusals = (
  ledger: SettleLedger,
  settled: SettledFinding,
): ReadonlyArray<Refusal> => {
  const { reviewOpId, findingId } = settled
  const listed = listedAs(ledger, settled)
  return Arr.match(elsewhereRefusals(ledger.entries, reviewOpId, findingId), {
    onNonEmpty: (refusals) => refusals,
    onEmpty: () =>
      Arr.some(listed, (entry) => Option.isNone(entry.path))
        ? [new FindingNamesNoFile({ reviewOpId, findingId })]
        : Arr.length(listed) > 1
          ? [new FindingListedTwice({ reviewOpId, findingId })]
          : Arr.empty(),
  })
}

/**
 * Step 4 for one finding: the path it names, then the tree it was raised
 * against.
 */
const changeRefusals = (
  ledger: SettleLedger,
  span: SessionSpan,
  settled: SettledFinding,
  change: SettlingChange,
): ReadonlyArray<Refusal> => {
  const { reviewOpId, findingId } = settled
  const named = Arr.findFirst(listedAs(ledger, settled), (entry) => entry.path)
  return Option.match(named, {
    onNone: () => Arr.empty(),
    onSome: (path) =>
      Arr.some(change.paths, (changed) => namesPath(path, changed.path))
        ? restoresRaised(span, settled, change.to)
        : [new ChangeMissesFinding({ reviewOpId, findingId, path })],
  })
}

/**
 * The refusal of a change logged to `to`, the tree handed to the review
 * that raised `settled`; none when it is another tree, or when the log
 * does not have that review's tree.
 */
const restoresRaised = (
  span: SessionSpan,
  settled: SettledFinding,
  to: Revision,
): ReadonlyArray<Refusal> =>
  Option.contains(raisedTreeOf(span, settled.reviewOpId), to)
    ? [
        new ChangeRestoresRaised({
          reviewOpId: settled.reviewOpId,
          findingId: settled.findingId,
          tree: to,
        }),
      ]
    : Arr.empty()

/** The ledger's entries for the finding `settled` names, in its order. */
const listedAs = (
  ledger: SettleLedger,
  settled: SettledFinding,
): ReadonlyArray<LedgerFinding> =>
  Arr.filter(
    Arr.filter(ledger.entries, Schema.is(LedgerFinding)),
    (entry) =>
      entry.reviewOpId === settled.reviewOpId &&
      entry.findingId === settled.findingId,
  )

/** The tree handed to review `reviewOpId` in `span`, when the log has it. */
const raisedTreeOf = (
  span: SessionSpan,
  reviewOpId: OpId,
): Option.Option<Revision> =>
  Option.flatMap(
    attemptOf(spanLine(ownSpan(span)), reviewOpId),
    (attempt) => attempt.tree,
  )

/** The summary of the finding `settled` names, as the ledger read it. */
const summaryOf = (
  ledger: SettleLedger,
  settled: SettledFinding,
): Option.Option<string> => {
  const read: ReadonlyArray<Finding> = Arr.flatMap(
    Arr.filter(
      ledger.findings,
      (each) => each.reviewOpId === settled.reviewOpId,
    ),
    (each: ReviewFindingsRead): ReadonlyArray<Finding> => each.findings,
  )
  return Option.map(
    Arr.findFirst(read, (finding) => finding.id === settled.findingId),
    (finding) => finding.summary,
  )
}
