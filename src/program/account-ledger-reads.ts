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
// justification's to name. The ledger is then built in Features.
import { Array as Arr, Effect, Match, Option, Result } from "effect"
import type { Account } from "../domain/account.ts"
import type { MalformedFindings, NoFindingsBlock } from "../domain/findings.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { CorrectionNeed } from "../features/account-corrections.ts"
import { withFindings } from "../features/account-findings.ts"
import type { CorrectionRead } from "../features/account-known.ts"
import type { SessionSpan } from "../features/account-session.ts"
import { findingLedger } from "../features/finding-ledger.ts"
import {
  knownReadOf,
  ledgerNeeds,
} from "../features/finding-ledger-corrections.ts"
import { spanLine } from "../features/finding-ledger-line.ts"
import { ownSpan } from "../features/finding-ledger-session.ts"
import {
  type HandoffContent,
  type LedgerReview,
  ledgerReviews,
  needsHandoff,
  type ReviewRead,
  reviewFindingsOf,
} from "../features/finding-ledger-set.ts"
import {
  decodeFindingsBlock,
  decodeLastFindingsBlock,
} from "../format/findings.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import { correctionReads } from "./account-correction-reads.ts"
import { handoffTextIn, type StateDirectory } from "./account-handoff.ts"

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
  Effect.gen(function* () {
    const span = ownSpan(selected)
    const events = Arr.map(span.events, eventOf)
    const reviews = yield* Effect.forEach(
      ledgerReviews(events),
      reviewRead(state),
    )
    const corrections = yield* correctionsFor(
      state,
      ledgerNeeds(span, Arr.map(reviews, reviewFindingsOf)),
      known,
    )
    const line = spanLine(span)
    const entries = findingLedger({ events, line, reviews, corrections })
    return withFindings(account, entries)
  })

/** A logged event's event. */
const eventOf = (entry: { readonly event: ProjectEvent }): ProjectEvent =>
  entry.event

/** A review with its handoff read, when its findings were not recorded. */
const reviewRead =
  (state: StateDirectory) =>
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
 * was made for the same need, else read here, the directory listed once.
 */
const correctionsFor = (
  state: StateDirectory,
  needs: ReadonlyArray<CorrectionNeed>,
  known: ReadonlyArray<CorrectionRead>,
): Effect.Effect<ReadonlyArray<CorrectionRead>> => {
  const reused = Arr.getSomes(
    Arr.map(needs, (need) => knownReadOf(known, need)),
  )
  const fresh = Arr.filter(needs, (need) =>
    Option.isNone(knownReadOf(known, need)),
  )
  return Effect.map(
    correctionReads(state.files, state.stateDir, fresh),
    (read) => Arr.appendAll(reused, read.reads),
  )
}
