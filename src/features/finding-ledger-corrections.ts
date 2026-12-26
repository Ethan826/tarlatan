// The corrections the finding ledger reads (dogfood-53, ruling 1): every
// correction launched in the session's span whose approval names a review
// with at least one finding, its findings as the ledger's set reads them
// (finding-ledger-set.ts), so a copy written for a review from before
// `FindingsRecorded` is judged against its handoff's block; and, for each,
// the read the justification already made for exactly the same need (owner
// ruling R6), so the ledger reads again only what the justification could
// not, or read from events of another session. Then
// what a usable correction on the current line answered: the qualified ids
// of the findings its contract copy holds a section for, or none when its
// copy is missing or free-form. Pure and total.
import { Array as Arr, Equivalence, Option, Result, Schema } from "effect"
import { ContractCopy } from "../domain/account-justification.ts"
import { HandoffApproved, ReportRecorded } from "../domain/events.ts"
import { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { unchangedJustified } from "./account-correction-copy.ts"
import {
  type CorrectionNeed,
  reviewOf,
  spanCorrectionNeeds,
} from "./account-corrections.ts"
import type { FindingRecords } from "./account-finding-shown.ts"
import type { CorrectionRead } from "./account-known.ts"
import type { SessionSpan } from "./account-session.ts"
import type { ReviewFindings } from "./finding-ledger-set.ts"

/**
 * Each correction of `span` whose approval names a review of `sets` with
 * at least one finding, recording those findings (see the module comment).
 */
export const ledgerNeeds = (
  span: SessionSpan,
  sets: ReadonlyArray<ReviewFindings>,
): ReadonlyArray<CorrectionNeed> =>
  Arr.getSomes(Arr.map(spanCorrectionNeeds(span), withFindings(sets)))

/**
 * The read among `known` that the ledger can use for `need`: one made for
 * exactly the same need (operation, round, approval, recorded findings and
 * report) that read its findings; none when the ledger must read it itself,
 * as when an event of another session changed what the justification read
 * (owner rulings R4 and R6).
 */
export const knownReadOf = (
  known: ReadonlyArray<CorrectionRead>,
  need: CorrectionNeed,
): Option.Option<CorrectionRead> =>
  Arr.findFirst(
    known,
    (read) =>
      sameNeed(read.need, need) &&
      Option.exists(read.answerable, Result.isSuccess),
  )

/** Whether two needs are the same in every field (owner ruling R6). */
const sameNeed = Equivalence.Struct({
  opId: Equivalence.strictEqual<OpId>(),
  round: Equivalence.Number,
  approval: Option.makeEquivalence(Schema.toEquivalence(HandoffApproved)),
  recorded: Option.makeEquivalence(Schema.toEquivalence(Findings)),
  report: Option.makeEquivalence(Schema.toEquivalence(ReportRecorded)),
})

/**
 * What correction `read` answered: the qualified ids its contract copy
 * holds a section for; none when its copy is missing or free-form, or its
 * findings could not be read, so the log cannot say (ruling 1).
 */
export const answeredIds = (
  records: FindingRecords,
  read: CorrectionRead,
): Option.Option<ReadonlyArray<string>> => {
  const copy = unchangedJustified(records, read).copy
  return Schema.is(ContractCopy)(copy)
    ? Option.some(Arr.map(copy.answered, (shown) => shown.qualifiedId))
    : Option.none()
}

/** `need` recording its review's findings, when that review has any. */
const withFindings =
  (sets: ReadonlyArray<ReviewFindings>) =>
  (need: CorrectionNeed): Option.Option<CorrectionNeed> =>
    Option.map(
      Option.flatMap(reviewOf(need), findingsIn(sets)),
      (findings) => ({ ...need, recorded: Option.some(findings) }),
    )

/** Review `reviewOpId`'s findings among `sets`, when it has any. */
const findingsIn =
  (sets: ReadonlyArray<ReviewFindings>) =>
  (reviewOpId: OpId): Option.Option<Findings> =>
    Option.filter(
      Option.flatMap(
        Arr.findFirst(sets, (each) => each.reviewOpId === reviewOpId),
        (each) => Result.getSuccess(each.set),
      ),
      Arr.isReadonlyArrayNonEmpty,
    )
