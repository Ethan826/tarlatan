// `tl await <opId>` on a check (dogfood-26 ruling 6): each round reads the
// log, and a `CheckEnded` of the op id is the result; else one UTC listing
// with groups, judged by Features (await-check.ts): the check alive waits
// on, and the check seen gone reads the log once more, giving its
// `CheckEnded` if one was appended meanwhile, another round if a new
// holder was recorded meanwhile, else `NotRun(Interrupted)`. Both paths
// that return an end give it with the read outcome, so a check whose
// command timed out ends `NotRun(TimedOut)` (dogfood-35 ruling 4).
// A listing that cannot be read or decoded fails the wait at once with
// `CommandRefused(ProcessListingUnreadable)` (ruling 5), never a retry or
// a guess, before any timeout is checked. After each round the timeout, if
// any, is checked, and the sleep is the poll interval or the time left, as
// for any other operation (await-wait.ts). Another operation's end never
// counts, since every match is by op id.
import { Clock, Duration, Effect, Match, Option, Ref } from "effect"
import { constVoid } from "effect/Function"
import type { Cause } from "effect"
import type { AwaitTimedOut, WaitState } from "../domain/await.ts"
import type { CheckEndRead } from "../domain/check-read-outcome.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import {
  awaitedEndOf,
  checkListingVerdict,
  interruptedEnd,
} from "../features/await-check.ts"
import { deadlineOf, initialWaitState } from "../features/await-wait.ts"
import { holderStartedSince } from "../features/check-liveness.ts"
import { nextPause, type WaitTerms } from "../features/await-wait.ts"
import { type CheckRecord, checkNamed } from "../features/check-record.ts"
import type { AwaitReads } from "./await-reads.ts"
import { listingOf, rowsOrRefused } from "./check-listing.ts"
import type { CommandRefused } from "./session-errors.ts"

/**
 * A wait's own end: the timeout, or a listing that could not be read,
 * refused with `ProcessListingUnreadable`.
 */
export type WaitStop = AwaitTimedOut | CommandRefused

/**
 * The failures of a wait on a check: the reads' `E`, a {@link WaitStop},
 * and a check the log no longer names.
 */
export type CheckWaitFailures<E> = E | WaitStop | Cause.NoSuchElementError

/** What a round left: the end found, or the state of the wait. */
interface CheckRound {
  readonly ended: Option.Option<CheckEndRead>
  readonly state: WaitState
}

/**
 * Waits on check `opId`, which the log names, until it ends or reads as
 * interrupted (see the module comment). Fails with the reads' failures,
 * `CommandRefused(ProcessListingUnreadable)` or `AwaitTimedOut`.
 */
export const awaitCheck = <E>(
  reads: AwaitReads<E>,
  opId: OpId,
  timeoutSeconds: Option.Option<number>,
) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis
    const deadline = deadlineOf(started, timeoutSeconds)
    const terms: WaitTerms = { opId, deadline, timeoutSeconds }
    return yield* checkWait(reads, terms, initialWaitState(true))
  })

/** Repeats rounds with a timeout check and pause between them. */
const checkWait = <E>(
  reads: AwaitReads<E>,
  terms: WaitTerms,
  state: WaitState,
): Effect.Effect<CheckEndRead, CheckWaitFailures<E>> =>
  Effect.gen(function* () {
    const current = yield* Ref.make(yield* checkRound(reads, terms.opId, state))
    yield* Effect.whileLoop({
      while: () => Option.isNone(Ref.getUnsafe(current).ended),
      body: () => nextCheckRound(reads, terms, current),
      step: constVoid,
    })
    return yield* Effect.orDie(Effect.fromOption(Ref.getUnsafe(current).ended))
  })

/** The pause, then the next round, stored for the following iteration. */
const nextCheckRound = <E>(
  reads: AwaitReads<E>,
  terms: WaitTerms,
  current: Ref.Ref<CheckRound>,
) =>
  Effect.gen(function* () {
    const { state } = yield* Ref.get(current)
    yield* paused(terms, state)
    yield* Ref.set(current, yield* checkRound(reads, terms.opId, state))
  })

/** A round: the log, then, with no end, one listing and its verdict. */
const checkRound = <E>(reads: AwaitReads<E>, opId: OpId, state: WaitState) =>
  Effect.gen(function* () {
    const events = yield* reads.readEvents
    const record = yield* Effect.fromOption(checkNamed(events, opId))
    return yield* Option.match(record.ended, {
      onSome: () => Effect.succeed(endedIn(record, state)),
      onNone: () => listedRound(reads, record, state),
    })
  })

/** A round that found the check's end: the end with its read outcome. */
const endedIn = (record: CheckRecord, state: WaitState): CheckRound => ({
  ended: awaitedEndOf(record),
  state,
})

/** A round's listing and what it means for the wait on `record`. */
const listedRound = <E>(
  reads: AwaitReads<E>,
  record: CheckRecord,
  state: WaitState,
) =>
  Effect.gen(function* () {
    const listing = yield* listingOf(reads.readListing)
    const rows = yield* rowsOrRefused(listing)
    return yield* Match.valueTags(checkListingVerdict(record, rows), {
      WaitState: (next) => Effect.succeed(waitingIn(next)),
      LauncherSeenGone: () => goneRead(reads, record, state),
    })
  })

/** A round with no end, the wait now in `state`. */
const waitingIn = (state: WaitState): CheckRound => ({
  ended: Option.none(),
  state,
})

/**
 * The read after the check `judged` was seen gone: its end, no end yet
 * when a holder started since `judged` was read, or interrupted.
 */
const goneRead = <E>(
  reads: AwaitReads<E>,
  judged: CheckRecord,
  state: WaitState,
) => Effect.map(reads.readEvents, goneRound(judged, state))

/**
 * The round once the check `judged` was seen gone, from the log read
 * after: its `CheckEnded` if appended, with its read outcome; else, when
 * the log names a holder
 * that started after `judged` was read, the listing was judged against
 * a stale holder, so the wait goes on and the next round judges the new
 * one (correction F1 of review mxe4ebka-qkut4m); else
 * `NotRun(Interrupted)`. A holder started after the listing cannot be
 * missed: only a live launcher appends one, and the listing would have
 * shown it alive.
 */
const goneRound =
  (judged: CheckRecord, state: WaitState) =>
  (events: ReadonlyArray<ProjectEvent>): CheckRound => {
    const opId = judged.intended.opId
    const reread = checkNamed(events, opId)
    return Option.match(Option.flatMap(reread, awaitedEndOf), {
      onSome: (ended) => ({ ended: Option.some(ended), state }),
      onNone: () =>
        Option.exists(reread, holderStartedSince(judged))
          ? waitingIn(state)
          : { ended: Option.some(interruptedEnd(opId)), state },
    })
  }

/** The clock read, then the timeout's failure or the sleep. */
const paused = (terms: WaitTerms, state: WaitState) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const pause = yield* Effect.fromResult(nextPause(terms, state, now))
    yield* Effect.sleep(Duration.millis(pause))
  })
