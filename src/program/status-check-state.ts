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
import { Array as Arr, Effect, Match, Result } from "effect"
import type { GroupedProcess } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import {
  AttemptIncomplete,
  AwaitingHandoff,
  Interrupted,
  OpenNoAttempt,
  type OpenSession,
  Rejected,
  type SessionState,
} from "../domain/session-state.ts"
import { checkAlive, judgedStale, unended } from "../features/check-liveness.ts"
import {
  type CheckRecord,
  checksIn,
  sessionCheckItems,
} from "../features/check-record.ts"
import { type GroupListing, sessionChecksOf } from "../features/check-status.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
import { listingFor } from "./check-listing.ts"

/** A change to an open session's facts. */
type SessionChange = (session: OpenSession) => OpenSession

/** The log's events and the listing its checks are judged by together. */
interface JudgedChecks {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly listing: GroupListing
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
 * log is read again with `readEvents`, and if that read shows the check
 * ended or a holder started since, the listing was judged against a stale
 * holder: the checks are judged again, with a new listing, over the read
 * after it, as `tl await` takes another round (correction F2 of review
 * mxene088-rc78xu). Fails only as `readEvents` fails. `status` uses this.
 */
export const stateWithRereadChecks = <E>(
  readProcesses: ReadProcesses,
  readEvents: Effect.Effect<ReadonlyArray<ProjectEvent>, E>,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): Effect.Effect<SessionState, E> =>
  Effect.map(judgedChecks(readProcesses, readEvents, events), (judged) =>
    withSession(state, checkedWith(judged.events, judged.listing)),
  )

/**
 * The listing the checks of `events` need, with the events they are
 * judged over: `events`, or a later read when the listing was judged
 * against a stale holder (see {@link stateWithRereadChecks}).
 */
const judgedChecks = <E>(
  readProcesses: ReadProcesses,
  readEvents: Effect.Effect<ReadonlyArray<ProjectEvent>, E>,
  events: ReadonlyArray<ProjectEvent>,
): Effect.Effect<JudgedChecks, E> =>
  Effect.flatMap(listingFor(readProcesses, checksIn(events)), (listing) =>
    Result.match(listing, {
      onFailure: () => Effect.succeed({ events, listing }),
      onSuccess: (rows) =>
        Arr.some(checksIn(events), seenGone(rows))
          ? rereadJudged(readProcesses, readEvents, { events, listing }, rows)
          : Effect.succeed({ events, listing }),
    }),
  )

/**
 * The log read after the listing `rows`: `judged` when no check it showed
 * gone has moved on since, else the checks judged again over that read.
 */
const rereadJudged = <E>(
  readProcesses: ReadProcesses,
  readEvents: Effect.Effect<ReadonlyArray<ProjectEvent>, E>,
  judged: JudgedChecks,
  rows: ReadonlyArray<GroupedProcess>,
): Effect.Effect<JudgedChecks, E> =>
  Effect.flatMap(readEvents, (reread) =>
    judgedStale(checksIn(judged.events), rows, reread)
      ? judgedChecks(readProcesses, readEvents, reread)
      : Effect.succeed(judged),
  )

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

/** `state` with its open session changed by `change`, if one is open. */
const withSession = (
  state: SessionState,
  change: SessionChange,
): SessionState =>
  Match.value(state).pipe(
    Match.tag("OpenNoAttempt", noAttemptWith(change)),
    Match.tag("Rejected", rejectedWith(change)),
    Match.tag("AttemptIncomplete", incompleteWith(change)),
    Match.tag("Interrupted", interruptedWith(change)),
    Match.tag("AwaitingHandoff", awaitingWith(change)),
    Match.orElse(() => state),
  )

/** `OpenNoAttempt` with its session changed. */
const noAttemptWith =
  (change: SessionChange) =>
  (open: OpenNoAttempt): SessionState =>
    new OpenNoAttempt({ session: change(open.session) })

/** `Rejected` with its session changed. */
const rejectedWith =
  (change: SessionChange) =>
  (open: Rejected): SessionState =>
    new Rejected({ session: change(open.session), fromOpId: open.fromOpId })

/** `AttemptIncomplete` with its session changed. */
const incompleteWith =
  (change: SessionChange) =>
  (open: AttemptIncomplete): SessionState =>
    new AttemptIncomplete({
      session: change(open.session),
      incomplete: open.incomplete,
    })

/** `Interrupted` with its session changed. */
const interruptedWith =
  (change: SessionChange) =>
  (open: Interrupted): SessionState =>
    new Interrupted({
      session: change(open.session),
      incomplete: open.incomplete,
    })

/** `AwaitingHandoff` with its session changed. */
const awaitingWith =
  (change: SessionChange) =>
  (open: AwaitingHandoff): SessionState =>
    new AwaitingHandoff({
      session: change(open.session),
      opId: open.opId,
      role: open.role,
      outcome: open.outcome,
      usable: open.usable,
    })
