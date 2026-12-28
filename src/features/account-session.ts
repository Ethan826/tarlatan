// Which session `tl account` accounts for (dogfood-40b1 ruling 1): the
// named one, else the open one, else the one closed last in log order; and
// the events that belong to it, from its `SessionOpened` to its own close
// or the next open, as the session fold assigns them (session.ts).
import { Array as Arr, Option, Order, Result, Schema } from "effect"
import { NoSessionToAccount, SessionUnknown } from "../domain/account.ts"
import {
  type LoggedEvent,
  type LogPosition,
  SessionClosed,
  SessionOpened,
} from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionId } from "../domain/session.ts"

/**
 * One session's span of the log: its opening and where it was written,
 * the events after it that belong to it, and the position of its close,
 * none while it is open.
 */
export interface SessionSpan {
  readonly opened: SessionOpened
  readonly openedAt: LogPosition
  readonly events: ReadonlyArray<LoggedEvent>
  readonly closedAt: Option.Option<LogPosition>
}

/**
 * The session to account for in `logged` (ruling 1): `named` when given,
 * refused with `SessionUnknown` when the log holds no such session;
 * otherwise the open session, else the one closed last in log order. A
 * log with no session is refused with `NoSessionToAccount`, naming
 * `logPath`.
 */
export const selectSession = (
  logged: ReadonlyArray<LoggedEvent>,
  named: Option.Option<SessionId>,
  logPath: string,
): Result.Result<SessionSpan, SessionUnknown | NoSessionToAccount> =>
  Option.match(named, {
    onNone: () => defaultSpan(spansOf(logged), logPath),
    onSome: (sessionId) => namedSpan(spansOf(logged), sessionId),
  })

/** Every session's span, in the order the sessions opened. */
export const spansOf = (
  logged: ReadonlyArray<LoggedEvent>,
): ReadonlyArray<SessionSpan> => Arr.getSomes(Arr.map(logged, spanAt(logged)))

/**
 * The span of the last opening in `logged`, found first and built alone
 * by the rules of every span (dogfood-55 ruling 11, F3), so it equals the
 * last of {@link spansOf} without building the others; none with no
 * opening.
 */
export const lastSpanOf = (
  logged: ReadonlyArray<LoggedEvent>,
): Option.Option<SessionSpan> =>
  Option.flatMap(Arr.findLastIndex(logged, isOpening), (index) =>
    Option.flatMap(Arr.get(logged, index), (entry) =>
      spanAt(logged)(entry, index),
    ),
  )

/** The last span of session `sessionId`, or `SessionUnknown`. */
const namedSpan = (
  spans: ReadonlyArray<SessionSpan>,
  sessionId: SessionId,
): Result.Result<SessionSpan, SessionUnknown> =>
  Result.fromOption(
    Arr.findLast(spans, (span) => span.opened.sessionId === sessionId),
    () => new SessionUnknown({ sessionId }),
  )

/**
 * The open session, which only the last opening can be, else the session
 * closed last; `NoSessionToAccount` when there is none.
 */
const defaultSpan = (
  spans: ReadonlyArray<SessionSpan>,
  logPath: string,
): Result.Result<SessionSpan, NoSessionToAccount> =>
  Result.fromOption(
    Option.orElse(
      Option.filter(Arr.last(spans), (span) => Option.isNone(span.closedAt)),
      () => closedLast(spans),
    ),
    () => new NoSessionToAccount({ logPath }),
  )

/** The span whose close is the last in the log, if any closed. */
const closedLast = (
  spans: ReadonlyArray<SessionSpan>,
): Option.Option<SessionSpan> =>
  Arr.last(
    Arr.sort(
      Arr.filter(spans, (span) => Option.isSome(span.closedAt)),
      Order.mapInput(Order.Number, closePosition),
    ),
  )

/** The position of a span's close; 0 for one still open. */
const closePosition = (span: SessionSpan): number =>
  Option.getOrElse(span.closedAt, () => 0)

/** The span starting at `entry`, when it is a `SessionOpened`. */
const spanAt =
  (logged: ReadonlyArray<LoggedEvent>) =>
  (entry: LoggedEvent, index: number): Option.Option<SessionSpan> =>
    Option.map(
      Option.liftPredicate(entry.event, Schema.is(SessionOpened)),
      (opened) => spanOf(opened, entry.position, Arr.drop(logged, index + 1)),
    )

/**
 * The span of `opened`, written at `openedAt`, over the events after it:
 * up to its own close or the next opening, whichever comes first.
 */
const spanOf = (
  opened: SessionOpened,
  openedAt: LogPosition,
  rest: ReadonlyArray<LoggedEvent>,
): SessionSpan => {
  const end = Arr.findFirstIndex(rest, endsSpan(opened.sessionId))
  const events = Option.match(end, {
    onNone: () => rest,
    onSome: (index) => Arr.take(rest, index),
  })
  const closedAt = Option.flatMap(end, (index) =>
    Option.map(Option.filter(Arr.get(rest, index), isClose), positionOf),
  )
  return { opened, openedAt, events, closedAt }
}

/** Whether `entry` ends the span of `sessionId`: its close or any opening. */
const endsSpan =
  (sessionId: SessionId) =>
  (entry: LoggedEvent): boolean =>
    Schema.is(SessionOpened)(entry.event) || closes(sessionId, entry.event)

/** Whether `event` is the close of session `sessionId`. */
const closes = (sessionId: SessionId, event: ProjectEvent): boolean =>
  Schema.is(SessionClosed)(event) && event.sessionId === sessionId

/** Whether `entry` is an opening. */
const isOpening = (entry: LoggedEvent): boolean =>
  Schema.is(SessionOpened)(entry.event)

/** Whether `entry` is a close. */
const isClose = (entry: LoggedEvent): boolean =>
  Schema.is(SessionClosed)(entry.event)

/** Where `entry` was written. */
const positionOf = (entry: LoggedEvent): LogPosition => entry.position
