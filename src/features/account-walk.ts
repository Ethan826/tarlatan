// The walk of `tl account` (dogfood-40b1 ruling 2): one chain of a
// session's tree events in log order. Every event that sets the session's
// tree (`SnapshotKept` at open, at each attempt's start and end, and at
// each logged change) makes a link from the chain's tree before it; a
// link's start that differs from the chain's tree is a gap row first. At
// the first event or state the input domain does not support the walk
// stops with a row that names it (ruling 3); the rows before it stand.
// Pure and total: the rows carry no paths yet, which Program reads.
import { Array as Arr, Match, Option } from "effect"
import { UnsupportedReasons } from "../domain/account-vocabularies.ts"
import { AtEvent, type AccountRow, Unsupported } from "../domain/account.ts"
import type { LoggedEvent } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionSpan } from "./account-session.ts"
import {
  awaitedBy,
  changedBy,
  finishedBy,
  intendedBy,
  pendingStopped,
} from "./account-walk-events.ts"
import {
  emptyWalk,
  keptBy,
  stopped,
  type WalkState,
} from "./account-walk-steps.ts"

/**
 * The walk of one session: its rows in log order (links with no paths yet,
 * and exclude-rules changes), the last tree the chain reached (none when
 * the walk stopped), and the row that stopped it, if one did.
 */
export interface Walk {
  readonly rows: ReadonlyArray<AccountRow>
  readonly finalTree: Option.Option<Revision>
  readonly stop: Option.Option<Unsupported>
}

/**
 * Walks `span` (see the module comment). After the last event, an intent
 * or a finish whose kept tree never came stops the walk at itself; then an
 * attempt whose intent has no `Finished` stops it as running, at its
 * intent, keeping only the rows before it, and a session whose open tree
 * was never kept stops at its open.
 */
export const walkSession = (span: SessionSpan): Walk =>
  endOf(span, Arr.reduce(span.events, emptyWalk, stepOf(span)))

/**
 * One event's effect on the walk; nothing once it has stopped, and nothing
 * for an event that neither sets the tree nor is unsupported. Before any
 * other, a kept tree an intent or a finish awaits must come (F1).
 */
const stepOf =
  (span: SessionSpan) =>
  (state: WalkState, entry: LoggedEvent): WalkState =>
    Option.isSome(state.stop) || !counts(span, entry.event)
      ? state
      : eventStep(span, awaitedBy(state, entry.event), entry)

/** An event's effect once any awaited tree is settled. */
const eventStep = (
  span: SessionSpan,
  state: WalkState,
  entry: LoggedEvent,
): WalkState =>
  Option.isSome(state.stop)
    ? state
    : Option.match(unsupportedReason(entry.event), {
        onNone: () => treeStep(span, state, entry),
        onSome: (reason) =>
          stopped(state, reason, entry.position, Option.none(), ""),
      })

/**
 * Whether `event` matters to the walk: it is unsupported, or it is an
 * intent, a finish, or the session's kept tree or logged change.
 */
const counts = (span: SessionSpan, event: ProjectEvent): boolean =>
  Option.isSome(unsupportedReason(event)) ||
  Match.value(event).pipe(
    Match.tag(
      "SnapshotKept",
      "ChangeRecorded",
      (own) => own.sessionId === span.opened.sessionId,
    ),
    Match.tag("Intended", "Finished", () => true),
    Match.orElse(() => false),
  )

/**
 * The reason an event is outside the supported set (ruling 3): any retry
 * or back-up request or result, and a step the owner ended; none for every
 * other event.
 */
export const unsupportedReason = (event: ProjectEvent) =>
  Match.value(event).pipe(
    Match.tag("RetryRequested", () =>
      Option.some(UnsupportedReasons.RetryRequested),
    ),
    Match.tag("StepRetried", "RetryIncomplete", "RetryUnverified", () =>
      Option.some(UnsupportedReasons.RetryResult),
    ),
    Match.tag("BackUpRequested", () =>
      Option.some(UnsupportedReasons.BackUpRequested),
    ),
    Match.tag("BackedUp", "BackUpIncomplete", "BackUpUnverified", () =>
      Option.some(UnsupportedReasons.BackUpResult),
    ),
    Match.tag("StepEndedByOwner", () =>
      Option.some(UnsupportedReasons.EndedByOwner),
    ),
    Match.orElse(() => Option.none()),
  )

/** The effect of an event that may set the tree; others change nothing. */
const treeStep = (
  span: SessionSpan,
  state: WalkState,
  entry: LoggedEvent,
): WalkState =>
  Match.value(entry.event).pipe(
    Match.tag("SnapshotKept", (kept) =>
      kept.sessionId === span.opened.sessionId
        ? keptBy(span.opened.baseRevision, state, entry.position, kept)
        : state,
    ),
    Match.tag("Intended", (intent) =>
      intendedBy(state, entry.position, intent),
    ),
    Match.tag("Finished", (finish) =>
      finishedBy(state, entry.position, finish),
    ),
    Match.tag("ChangeRecorded", (change) =>
      change.sessionId === span.opened.sessionId
        ? changedBy(state, entry.position, change)
        : state,
    ),
    Match.orElse(() => state),
  )

/** The walk once every event is read (see {@link walkSession}). */
const endOf = (span: SessionSpan, state: WalkState): Walk => {
  const settled = Option.isSome(state.stop) ? state : pendingStopped(state)
  const ended = Option.isSome(settled.stop)
    ? settled
    : unfinished(span, settled)
  return {
    rows: ended.rows,
    finalTree: Option.isSome(ended.stop) ? Option.none() : ended.chain,
    stop: ended.stop,
  }
}

/**
 * A running attempt stops the walk at its intent; with none, a chain that
 * never started stops it at the open.
 */
const unfinished = (span: SessionSpan, state: WalkState): WalkState =>
  Option.match(Arr.head(state.running), {
    onSome: (running) => stoppedAt(state, running),
    onNone: () =>
      Option.isNone(state.chain)
        ? stopped(
            state,
            UnsupportedReasons.OpenNotKept,
            span.openedAt,
            Option.none(),
            "",
          )
        : state,
  })

/**
 * The walk stopped at a running attempt's intent, with only the rows
 * before it: a gap row appended at its later kept start is after the stop
 * and is never read (review mxmmlu4z-2f4wyc F3).
 */
const stoppedAt = (state: WalkState, running: AtEvent): WalkState => ({
  ...state,
  rows: Arr.filter(state.rows, (row) => row.position < running.position),
  stop: Option.some(
    new Unsupported({
      reason: UnsupportedReasons.AttemptRunning,
      where: running,
      detail: "",
    }),
  ),
})
