// The session state `status` prints, with the open session's checks added
// as `report.state.session.checks` (dogfood-26 ruling 8), the check in
// progress read from every check in the log, as admission reads it
// (correction F3 of review mxe0psfa-jmvtk3): the fold leaves
// them out, since whether a check with no end still runs needs a UTC
// listing with groups, which is taken here only when some check has no
// end. A listing that cannot be read never fails `status`: the checks
// name its reason (check-status.ts). A listing that shows a check gone is
// judged again over a later read of the log when that read shows the check
// moved on, as `tl await` does (correction F2 of review mxene088-rc78xu).
// Status writes nothing.
import { Array as Arr, Boolean, Effect, Ref, Result } from "effect"
import { constVoid } from "effect/Function"
import type { GroupedProcess } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionState } from "../domain/session-state.ts"
import { checkAlive, judgedStale, unended } from "../features/check-liveness.ts"
import {
  type CheckRecord,
  checksIn,
  sessionCheckItems,
} from "../features/check-record.ts"
import { type GroupListing, sessionChecksOf } from "../features/check-status.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
import { listingFor } from "./check-listing.ts"
import type { LogRead } from "./command-start.ts"
import { type SessionChange, withSession } from "./status-session-change.ts"

/**
 * A read of the log and the listing its checks are judged by together:
 * the read `status` adopts for everything it returns (C2 of dogfood-27).
 */
export interface JudgedRead<R> {
  readonly read: R
  readonly listing: GroupListing
}

/** The log's events and the listing its checks are judged by together. */
type JudgedChecks = JudgedRead<ReadonlyArray<ProjectEvent>>

/** How a read is taken again and its events read. */
interface Rereading<R, E> {
  readonly readProcesses: ReadProcesses
  readonly readAgain: Effect.Effect<R, E>
  readonly eventsOf: (read: R) => ReadonlyArray<ProjectEvent>
}

/**
 * `state` with its open session's `checks`, read over `events` and, when
 * a check has no end, one listing from `readProcesses`; unchanged when no
 * session is open. The log is never read again, so this is
 * {@link stateWithRereadChecks} with `events` as the later read too.
 */
export const stateWithChecks = (
  readProcesses: ReadProcesses,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): Effect.Effect<SessionState> =>
  stateWithRereadChecks(readProcesses, Effect.succeed(events), events, state)

/**
 * `state` with its open session's `checks`, read over `events` and, when
 * a check has no end, one listing from `readProcesses`; unchanged when no
 * session is open. When the listing shows a check with no end gone, the
 * log is read again with `readAgain`, and if that read shows the check
 * ended or a holder started since, the listing was judged against a stale
 * holder: the checks are judged again, with a new listing, over the read
 * after it, as `tl await` takes another round (correction F2 of review
 * mxene088-rc78xu). Fails only as `readAgain` fails. `status` reads the
 * same way through {@link judgedLogRead}, which keeps the whole read.
 */
export const stateWithRereadChecks = <E>(
  readProcesses: ReadProcesses,
  readAgain: Effect.Effect<ReadonlyArray<ProjectEvent>, E>,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): Effect.Effect<SessionState, E> =>
  Effect.map(
    judgedOver({ readProcesses, readAgain, eventsOf: same }, events),
    stateFrom(state),
  )

/**
 * The read of the log `status` adopts, with the listing its checks are
 * judged by (C2 of dogfood-27): `first`, or a later read from `readAgain`
 * when the listing showed a check gone that the later read shows ended or
 * started a new holder since (see {@link stateWithRereadChecks}). Status
 * folds its state, its line, its awaited review and its check facts from
 * that one read, so `next` judges one log position. Fails only as
 * `readAgain` fails.
 */
export const judgedLogRead = <E>(
  readProcesses: ReadProcesses,
  readAgain: Effect.Effect<LogRead, E>,
  first: LogRead,
): Effect.Effect<JudgedRead<LogRead>, E> =>
  judgedOver({ readProcesses, readAgain, eventsOf: eventsOfRead }, first)

/**
 * `state` with its open session's `checks` judged over `events` and
 * `listing`, the pair {@link judgedLogRead} gives; unchanged when no
 * session is open.
 */
export const stateJudgedWith = (
  state: SessionState,
  events: ReadonlyArray<ProjectEvent>,
  listing: GroupListing,
): SessionState => withSession(state, checkedWith(events, listing))

/**
 * The listing the checks of `first` need, with the read they are judged
 * over: `first`, or a later read when the listing was judged against a
 * stale holder (see {@link stateWithRereadChecks}).
 */
const judgedOver = <R, E>(
  rereading: Rereading<R, E>,
  first: R,
): Effect.Effect<JudgedRead<R>, E> =>
  Effect.gen(function* () {
    const current = yield* Ref.make(yield* judgedRound(rereading, first))
    yield* Effect.whileLoop({
      while: () => Result.isFailure(Ref.getUnsafe(current)),
      body: () => nextJudgement(rereading, current),
      step: constVoid,
    })
    return yield* Effect.orDie(Effect.fromResult(Ref.getUnsafe(current)))
  })

/** Judges the next read when the previous round found a stale holder. */
const nextJudgement = <R, E>(
  rereading: Rereading<R, E>,
  current: Ref.Ref<Result.Result<JudgedRead<R>, R>>,
) =>
  Effect.flatMap(Ref.get(current), (round) =>
    Result.match(round, {
      onSuccess: () => Effect.void,
      onFailure: (read) =>
        Effect.flatMap(judgedRound(rereading, read), (next) =>
          Ref.set(current, next),
        ),
    }),
  )

/** One listing and, when needed, a reread to detect a stale judgement. */
const judgedRound = <R, E>(
  rereading: Rereading<R, E>,
  first: R,
): Effect.Effect<Result.Result<JudgedRead<R>, R>, E> =>
  Effect.gen(function* () {
    const checks = checksIn(rereading.eventsOf(first))
    const listing = yield* listingFor(rereading.readProcesses, checks)
    const judged: JudgedRead<R> = { read: first, listing }
    return yield* Result.match(listing, {
      onFailure: () => Effect.succeed(Result.succeed(judged)),
      onSuccess: (rows) =>
        Boolean.match(Arr.some(checks, seenGone(rows)), {
          onTrue: () => rereadJudged(rereading, judged, rows),
          onFalse: () => Effect.succeed(Result.succeed(judged)),
        }),
    })
  })

/**
 * The log read after the listing `rows`: `judged` when no check it showed
 * gone has moved on since, else the checks judged again over that read.
 */
const rereadJudged = <R, E>(
  rereading: Rereading<R, E>,
  judged: JudgedRead<R>,
  rows: ReadonlyArray<GroupedProcess>,
): Effect.Effect<Result.Result<JudgedRead<R>, R>, E> =>
  Effect.map(rereading.readAgain, (reread) =>
    Result.liftPredicate(
      judged,
      () => !movedOn(rereading, judged.read, rows, reread),
      () => reread,
    ),
  )

/**
 * Whether `reread` shows a check of `read` that `rows` showed gone ended
 * or with a holder started since (`judgedStale`).
 */
const movedOn = <R, E>(
  rereading: Rereading<R, E>,
  read: R,
  rows: ReadonlyArray<GroupedProcess>,
  reread: R,
): boolean =>
  judgedStale(
    checksIn(rereading.eventsOf(read)),
    rows,
    rereading.eventsOf(reread),
  )

/** `state` with its checks judged as `judged` says. */
const stateFrom =
  (state: SessionState) =>
  (judged: JudgedChecks): SessionState =>
    stateJudgedWith(state, judged.read, judged.listing)

/** The events themselves. */
const same = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ProjectEvent> => events

/** The events of one read of the log. */
const eventsOfRead = (read: LogRead): ReadonlyArray<ProjectEvent> => read.events

/** Whether a check has no end and `rows` show it gone. */
const seenGone =
  (rows: ReadonlyArray<GroupedProcess>) =>
  (record: CheckRecord): boolean =>
    unended(record) && !checkAlive(record, rows)

/** The session with its checks as `status` shows them. */
const checkedWith =
  (events: ReadonlyArray<ProjectEvent>, listing: GroupListing): SessionChange =>
  (session) => ({
    ...session,
    checks: sessionChecksOf(
      sessionCheckItems(events, session.opened.sessionId),
      session.currentTree,
      listing,
      checksIn(events),
    ),
  })
