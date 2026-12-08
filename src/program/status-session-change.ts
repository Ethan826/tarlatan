// A session state with its open session's facts changed, member by member:
// status adds the open session's checks this way (status-check-state.ts).
// Apart from that module so each stays short.
import { Match } from "effect"
import {
  AttemptIncomplete,
  AwaitingHandoff,
  Interrupted,
  OpenNoAttempt,
  type OpenSession,
  Rejected,
  type SessionState,
} from "../domain/session-state.ts"

/** A change to an open session's facts. */
export type SessionChange = (session: OpenSession) => OpenSession

/** `state` with its open session changed by `change`, if one is open. */
export const withSession = (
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
