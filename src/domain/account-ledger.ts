// What became of each finding of a session (dogfood-53; design 41a, "The
// set" and "Dispositions"): `tl account`'s section "Findings", one entry
// per finding of every review that left a report, each with exactly one
// disposition and what it rests on, and one entry for a review whose
// findings cannot be known. Built by Features into the one account
// structure, rendered by Format; nothing here decides a command.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { OverruleShown } from "./account-justification.ts"
import { ChangeAuthor, ChangeNote } from "./change-events.ts"
import { OpId } from "./ids.ts"
import { NotCounted } from "./settlement-not-counted.ts"

/**
 * The correction a disposition rests on: its operation and its round.
 */
export const CitedCorrection = Schema.Struct({
  opId: OpId,
  round: Schema.Int,
})
/** A correction cited; see {@link CitedCorrection}. */
export type CitedCorrection = typeof CitedCorrection.Type

const ledgerOverruledClass = Schema.TaggedClass<LedgerOverruled>()

/**
 * A `FindingOverruled` or, since dogfood-55, a `FindingOverruledElsewhere`
 * names the finding's review and id: the last such overrule of either
 * kind, with its ruling's text and the owner's note (ruling 1; dogfood-55
 * ruling 7).
 */
export class LedgerOverruled extends ledgerOverruledClass("LedgerOverruled", {
  overrule: OverruleShown,
}) {}

/**
 * A settlement a disposition rests on or stands beside (dogfood-56
 * rulings 10 and 11): the change that settles the finding, who logged it,
 * and the evidence recorded with it.
 */
export const CitedSettlement = Schema.Struct({
  changeOpId: OpId,
  by: ChangeAuthor,
  evidence: ChangeNote,
})
/** A settlement cited; see {@link CitedSettlement}. */
export type CitedSettlement = typeof CitedSettlement.Type

const ledgerSettledClass = Schema.TaggedClass<LedgerSettled>()

/**
 * At least one settlement of the finding is in force and no overrule
 * applies (dogfood-56 ruling 10): the last such settlement in the log,
 * and `reviewOpId`, the first review on the current line that covers its
 * change.
 */
export class LedgerSettled extends ledgerSettledClass("LedgerSettled", {
  settlement: CitedSettlement,
  reviewOpId: OpId,
}) {}

const ledgerAnsweredReviewedClass = Schema.TaggedClass<LedgerAnsweredReviewed>()

/**
 * A usable correction on the current line answered the finding, and
 * `reviewOpId`, the first usable review after it on that line, saw the
 * answer (ruling 1).
 */
export class LedgerAnsweredReviewed extends ledgerAnsweredReviewedClass(
  "LedgerAnsweredReviewed",
  { correction: CitedCorrection, reviewOpId: OpId },
) {}

const ledgerAnsweredNotReviewedClass =
  Schema.TaggedClass<LedgerAnsweredNotReviewed>()

/**
 * A usable correction on the current line answered the finding, and no
 * usable review stands after it on that line (ruling 1).
 */
export class LedgerAnsweredNotReviewed extends ledgerAnsweredNotReviewedClass(
  "LedgerAnsweredNotReviewed",
  { correction: CitedCorrection },
) {}

const ledgerNotAttributableClass = Schema.TaggedClass<LedgerNotAttributable>()

/**
 * A usable correction on the current line followed the finding's review,
 * and its approved copy is missing or free-form, so the log cannot say
 * which findings it answered (rulings 1 and 2).
 */
export class LedgerNotAttributable extends ledgerNotAttributableClass(
  "LedgerNotAttributable",
  { correction: CitedCorrection },
) {}

const ledgerSupersededClass = Schema.TaggedClass<LedgerSuperseded>()

/**
 * The finding's review is not on the current line: a back-up superseded
 * it, or a retry withdrew it (ruling 1).
 */
export class LedgerSuperseded extends ledgerSupersededClass(
  "LedgerSuperseded",
  {},
) {}

/** None of the other dispositions applies to the finding (ruling 1). */
export class LedgerOpen extends Schema.TaggedClass<LedgerOpen>()(
  "LedgerOpen",
  {},
) {}

/**
 * A finding's one disposition, the first that applies in the order the
 * members are listed (ruling 1).
 */
export const FindingDisposition = Schema.Union([
  LedgerOverruled,
  LedgerSettled,
  LedgerAnsweredReviewed,
  LedgerAnsweredNotReviewed,
  LedgerNotAttributable,
  LedgerSuperseded,
  LedgerOpen,
])
/** A finding's disposition; see {@link FindingDisposition}. */
export type FindingDisposition = typeof FindingDisposition.Type

/**
 * A settlement that awaits a review, as the ledger cites it (dogfood-56
 * ruling 11): the {@link CitedSettlement}, and since dogfood-57 (ruling
 * 2) `notCounted`, the same reason as its `SettlementAwaiting` holds, the
 * key absent when that has none.
 */
export const AwaitingSettlement = Schema.Struct({
  ...CitedSettlement.fields,
  notCounted: Schema.OptionFromOptionalKey(NotCounted),
})
/** A settlement awaiting a review; see {@link AwaitingSettlement}. */
export type AwaitingSettlement = typeof AwaitingSettlement.Type

/**
 * A finding's last awaiting settlement (dogfood-56 ruling 11): none by
 * default, and no key when none, so an entry with no such settlement
 * encodes as before.
 */
const awaitingField = Schema.OptionFromOptionalKey(AwaitingSettlement).pipe(
  Schema.withConstructorDefault(Effect.succeed(Option.none())),
)

/**
 * One finding of review `reviewOpId` (ruling 4): its qualified id, its
 * reviewer's id and severity as recorded, the path its recorded `file`
 * names (a trailing `:<digits>` removed), and its disposition. Since
 * dogfood-56, `awaitingSettlement` is its last settlement that awaits a
 * review, none when it has none and when it is overruled (ruling 11).
 */
export class LedgerFinding extends Schema.TaggedClass<LedgerFinding>()(
  "LedgerFinding",
  {
    qualifiedId: Schema.String,
    reviewOpId: OpId,
    findingId: Schema.String,
    severity: Schema.String,
    path: Schema.OptionFromOptionalKey(Schema.String),
    disposition: FindingDisposition,
    awaitingSettlement: awaitingField,
  },
) {}

const ledgerUnreadableClass = Schema.TaggedClass<LedgerUnreadable>()

/**
 * Review `reviewOpId`'s findings cannot be known, for `reason` (ruling
 * 5): its handoff cannot be read at its digest, or its findings block is
 * absent or does not decode where the findings must come from it. Not a
 * finding: the findings listed may not be all, and the account is
 * incomplete.
 */
export class LedgerUnreadable extends ledgerUnreadableClass(
  "LedgerUnreadable",
  { reviewOpId: OpId, reason: Schema.String },
) {}

/** One entry of the section: a finding, or a review unreadable. */
export const LedgerEntry = Schema.Union([LedgerFinding, LedgerUnreadable])
/** An entry of the section; see {@link LedgerEntry}. */
export type LedgerEntry = typeof LedgerEntry.Type

/**
 * The section's entries as an account holds them: none until Features adds
 * them, as the account's other added fields are (ruling 6).
 */
export const LedgerEntries = Schema.Array(LedgerEntry).pipe(
  Schema.withConstructorDefault(Effect.succeed(Arr.empty())),
)
