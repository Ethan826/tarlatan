// What `tl account` reads for its section "Findings" (dogfood-53), from the
// selected session's own events (owner ruling R4): the handoff of each
// review of the set whose findings were not recorded, read at its recorded
// digest as account-handoff.ts reads it, whether or not a correction
// followed, with its marker and its findings block decoded in Format, both
// by today's decoder and, for a usable review from before
// `FindingsRecorded`, as its last json block (owner ruling R3); and each
// correction whose review has findings, reusing the read the justification
// made for exactly the same need (owner ruling R6), so the state directory
// is listed again only for the corrections it did not read so (after a
// retry, say, for a review from before `FindingsRecorded`, or where an
// event of another session changed its need). Those reads change no
// justification, copy diagnostic or stop: their candidate problems are the
// justification's to name. The ledger is then built in Features. Since
// dogfood-54, `status` and `next` build the open session's ledger through
// the same function (`sessionLedger`), and keep the problems of its own
// scan of the directory, which the account leaves to its justification.
import { Array as Arr, Effect, Match, Option, Result } from "effect"
import type { Account } from "../domain/account.ts"
import type { CandidateUnreadable } from "../domain/account-justification.ts"
import type { FindingLedgerReport } from "../domain/finding-ledger-report.ts"
import type { LedgerEntry } from "../domain/account-ledger.ts"
import type {
  Findings,
  MalformedFindings,
  NoFindingsBlock,
} from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { CorrectionNeed } from "../features/account-corrections.ts"
import { withFindings } from "../features/account-findings.ts"
import { withLedgerSettled } from "../features/account-named-findings.ts"
import type { CorrectionRead } from "../features/account-known.ts"
import type { SessionSpan } from "../features/account-session.ts"
import { findingLedger, type LedgerInput } from "../features/finding-ledger.ts"
import {
  knownReadOf,
  ledgerNeeds,
} from "../features/finding-ledger-corrections.ts"
import { spanLine } from "../features/finding-ledger-line.ts"
import { ownSpan } from "../features/finding-ledger-session.ts"
import { spanSettlements } from "../features/span-settlements.ts"
import {
  type HandoffContent,
  type LedgerReview,
  ledgerReviews,
  needsHandoff,
  type ReviewRead,
  reviewFindingsOf,
  reviewSetOf,
} from "../features/finding-ledger-set.ts"
import {
  decodeFindingsBlock,
  decodeLastFindingsBlock,
} from "../format/findings.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import { correctionReads } from "./account-correction-reads.ts"
import {
  type HandoffDirectory,
  handoffTextIn,
  type StateDirectory,
} from "./account-handoff.ts"

/**
 * What the ledger lists for one review (see {@link reviewLedger}): its
 * entries, and its findings as read, with their summaries.
 */
export interface ReviewLedger {
  readonly entries: ReadonlyArray<LedgerEntry>
  readonly findings: Findings
}

/** Why a handoff's findings block gives no findings. */
export const blockReasons = {
  absent: "its findings block is absent",
  malformed: "its findings block does not decode",
}

/**
 * `account` with its section "Findings", from `span` and what was read in
 * `state`; `known` holds the justification's reads of its corrections.
 */
export const ledgeredAccount = (
  state: StateDirectory,
  selected: SessionSpan,
  account: Account,
  known: ReadonlyArray<CorrectionRead>,
): Effect.Effect<Account> =>
  Effect.map(ledgerRead(state, selected, known), (read) =>
    withLedgerSettled(
      withFindings(account, read.report.entries),
      selected,
      read.reviews,
    ),
  )

/**
 * The ledger of `selected` from what was read in `state` (see the module
 * comment), with each problem of the scan of the directory made for the
 * corrections not among `known`. `tl account`, `status` and `next` all
 * build it here (dogfood-54 ruling 4); the account drops the problems,
 * which its justification names.
 */
export const sessionLedger = (
  state: StateDirectory,
  selected: SessionSpan,
  known: ReadonlyArray<CorrectionRead>,
): Effect.Effect<FindingLedgerReport> =>
  Effect.map(ledgerRead(state, selected, known), (read) => read.report)

/**
 * {@link sessionLedger}'s ledger and the reviews it read, whose settled
 * findings the account also shows (ruling 13; review my7pzfyl-g3mm42 F1).
 */
const ledgerRead = (
  state: StateDirectory,
  selected: SessionSpan,
  known: ReadonlyArray<CorrectionRead>,
): Effect.Effect<{
  readonly report: FindingLedgerReport
  readonly reviews: ReadonlyArray<ReviewRead>
}> =>
  Effect.gen(function* () {
    const span = ownSpan(selected)
    const events = Arr.map(span.events, eventOf)
    const reviews = yield* Effect.forEach(
      ledgerReviews(events),
      reviewRead(state),
    )
    const { corrections, problems } = yield* correctionsFor(
      state,
      ledgerNeeds(span, Arr.map(reviews, reviewFindingsOf)),
      known,
    )
    const entries = ledgerOf(selected, { events, reviews, corrections })
    return { report: { entries, problems }, reviews }
  })

/**
 * The ledger of `selected` from its own `events`, its reviews read and
 * the reads of its corrections, with its line and its settlements
 * (dogfood-56).
 */
const ledgerOf = (
  selected: SessionSpan,
  read: Pick<LedgerInput, "events" | "reviews" | "corrections">,
): ReadonlyArray<LedgerEntry> =>
  findingLedger({
    ...read,
    line: spanLine(ownSpan(selected)),
    settlements: spanSettlements(selected),
  })

/**
 * What the ledger of `selected` lists for review `reviewOpId`, the one
 * an overrule elsewhere names (dogfood-55 ruling 10): its entries, built
 * by the ledger's own function from that review alone, and its findings
 * as the ledger reads them, none when it is not in the set or cannot be
 * read. Its handoff is read only when its findings were not recorded, with
 * the ledger's reader and decoder for its case. No correction is read: the
 * rule reads whether a finding is listed and whether it is overruled, the
 * first disposition, which no correction changes.
 */
export const reviewLedger = (
  state: HandoffDirectory,
  selected: SessionSpan,
  reviewOpId: OpId,
): Effect.Effect<ReviewLedger> =>
  Effect.gen(function* () {
    const span = ownSpan(selected)
    const events = Arr.map(span.events, eventOf)
    const named = Arr.filter(
      ledgerReviews(events),
      (review) => review.opId === reviewOpId,
    )
    const reviews = yield* Effect.forEach(named, reviewRead(state))
    const corrections = Arr.empty<CorrectionRead>()
    return {
      entries: ledgerOf(selected, { events, reviews, corrections }),
      findings: Arr.flatMap(reviews, findingsRead),
    }
  })

/** A logged event's event. */
const eventOf = (entry: { readonly event: ProjectEvent }): ProjectEvent =>
  entry.event

/** A review's findings as the ledger reads them; none when unreadable. */
const findingsRead = (read: ReviewRead): Findings =>
  Result.getOrElse(reviewSetOf(read), () => Arr.empty())

/**
 * A review with its handoff read, when its findings were not recorded;
 * with none read when they were, so a record is never checked against a
 * handoff.
 */
const reviewRead =
  (state: HandoffDirectory) =>
  (review: LedgerReview): Effect.Effect<ReviewRead> =>
    needsHandoff(review)
      ? Effect.map(handoffTextIn(state, review.report), (text) => ({
          review,
          handoff: Option.some(Result.map(text, contentOf)),
        }))
      : Effect.succeed({ review, handoff: Option.none() })

/** A handoff's text as the ledger judges it: its marker and its block. */
const contentOf = (text: string): HandoffContent => ({
  marked: Option.isSome(incompleteReason(text)),
  block: Result.mapError(decodeFindingsBlock(text), blockReason),
  lastBlock: Result.mapError(decodeLastFindingsBlock(text), blockReason),
})

/** Why a findings block gives no findings: absent, or not decoding. */
const blockReason = (error: NoFindingsBlock | MalformedFindings): string =>
  Match.valueTags(error, {
    NoFindingsBlock: () => blockReasons.absent,
    MalformedFindings: (malformed) =>
      `${blockReasons.malformed}: ${malformed.reason}`,
  })

/**
 * The read of each of `needs`: the justification's among `known` when it
 * was made for the same need, else read here, the directory listed once,
 * with the problems of that listing and its reads (dogfood-54 ruling 8).
 */
const correctionsFor = (
  state: StateDirectory,
  needs: ReadonlyArray<CorrectionNeed>,
  known: ReadonlyArray<CorrectionRead>,
): Effect.Effect<{
  readonly corrections: ReadonlyArray<CorrectionRead>
  readonly problems: ReadonlyArray<CandidateUnreadable>
}> => {
  const reused = Arr.getSomes(
    Arr.map(needs, (need) => knownReadOf(known, need)),
  )
  const fresh = Arr.filter(needs, (need) =>
    Option.isNone(knownReadOf(known, need)),
  )
  return Effect.map(
    correctionReads(state.files, state.stateDir, fresh),
    (read) => ({
      corrections: Arr.appendAll(reused, read.reads),
      problems: read.problems,
    }),
  )
}
