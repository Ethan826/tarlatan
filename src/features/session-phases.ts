// Questions the command rules ask of a session state (plan "Commands and
// their prerequisites"): whether a session is open, and which handoff,
// if any, the last attempt awaits, overrules included (v0.2.0).
import { Array as Arr, Match, Option, Schema } from "effect"
import type { OpId } from "../domain/ids.ts"
import {
  ChangesRequested,
  type StepOutcome,
  Success,
} from "../domain/outcomes.ts"
import { Roles } from "../domain/roles.ts"
import {
  AwaitingHandoff,
  NoSession,
  OpenNoAttempt,
  type OpenSession,
  Rejected,
  type SessionAttempt,
  SessionEnded,
  type SessionState,
} from "../domain/session-state.ts"
import { markerNoticed } from "./review-stopped.ts"
import { everyFindingOverruled, someFindingOverruled } from "./rulings.ts"
import { someSettlementAwaited } from "./settlement-awaited.ts"
import {
  type StoppedReviewFact,
  stoppedWithFindings,
} from "./stopped-review-fact.ts"

/** The open session's facts in `state`, or none when no session is open. */
export const openSessionOf = (
  state: SessionState,
): Option.Option<OpenSession> =>
  Match.value(state).pipe(
    Match.tag("NoSession", "SessionEnded", () => Option.none()),
    Match.orElse((open) => Option.some(open.session)),
  )

/**
 * The incomplete attempts `state` carries; none outside an incomplete or
 * interrupted session. `status` lists them and `next` gives each its
 * `step-ended` line through this one predicate (dogfood-14 owner ruling 1).
 */
export const incompleteOf = (
  state: SessionState,
): ReadonlyArray<SessionAttempt> =>
  Match.value(state).pipe(
    Match.tag("AttemptIncomplete", "Interrupted", (open) => open.incomplete),
    Match.orElse(() => Arr.empty()),
  )

/** No session is open: none was opened, or the last one closed. */
export const noneOpen = (state: SessionState): boolean =>
  Schema.is(NoSession)(state) || Schema.is(SessionEnded)(state)

/** An open session with no incomplete attempt (close `--abandoned`). */
export const openWithoutIncomplete = (state: SessionState): boolean =>
  Schema.is(OpenNoAttempt)(state) ||
  Schema.is(AwaitingHandoff)(state) ||
  Schema.is(Rejected)(state)

/** A usable attempt awaits its handoff (`reject`). */
export const awaitsUsable = (state: SessionState): boolean =>
  Schema.is(AwaitingHandoff)(state) && state.usable

/** A usable implement or correct awaits its review (`review`). */
export const awaitsReview = (state: SessionState): boolean =>
  Schema.is(AwaitingHandoff)(state) &&
  state.usable &&
  state.role !== Roles.Reviewer

/** A review that asked for changes awaits its correction (`correct`). */
export const awaitsCorrection = (state: SessionState): boolean =>
  Schema.is(AwaitingHandoff)(state) &&
  state.role === Roles.Reviewer &&
  Schema.is(ChangesRequested)(state.outcome)

/**
 * The review whose outcome is unusable and whose handoff `state` awaits:
 * one its reviewer may have stopped, by Features' `markerNoticed` (owner
 * ruling R8 of dogfood-33), `Unclassified`, `Crashed`, `RateLimited` and
 * `MaxTurns` alike; none in every other state. Program reads its handoff
 * for `correct` only then (dogfood-34 ruling 2).
 */
export const unusableReviewAwaited = (
  state: SessionState,
): Option.Option<AwaitingHandoff> =>
  Option.filter(
    Option.liftPredicate(state, Schema.is(AwaitingHandoff)),
    isUnusableReview,
  )

/** Whether {@link unusableReviewAwaited} finds a review in `state`. */
export const awaitsUnusableReview = (state: SessionState): boolean =>
  Option.isSome(unusableReviewAwaited(state))

/**
 * A review its reviewer stopped with findings awaits its correction
 * (`correct`; dogfood-34 ruling 1): an unusable review awaits its handoff
 * ({@link awaitsUnusableReview}) and `stopped`, what Program read of that
 * handoff, says it holds the marker and a findings block with at least one
 * finding. No fact, or any other, does not qualify.
 */
export const awaitsCorrectionAfterStop = (
  state: SessionState,
  stopped: Option.Option<StoppedReviewFact>,
): boolean =>
  awaitsUnusableReview(state) && Option.exists(stopped, stoppedWithFindings)

/**
 * Whether review `attempt` of `session` passes (client selection design,
 * "The policy"; dogfood-23 owner ruling 2): it finished usable, and
 * either succeeded or asked for changes, recorded at least one finding
 * and has every recorded finding overruled. The one predicate
 * {@link awaitsClose} judges the awaited review with, never restated. An
 * attempt of another role, or one with no `Finished`, does not pass.
 */
export const reviewPasses = (
  session: OpenSession,
  attempt: SessionAttempt,
): boolean =>
  attempt.intent.step.role === Roles.Reviewer &&
  Option.exists(attempt.finished, (finish) =>
    passes(session, attempt.intent.opId, finish.outcome),
  )

/**
 * A usable review awaits the close (`close --finished`): the awaited
 * review passes (see {@link reviewPasses}; v0.2.0 design, "Closing after
 * overrules"; owner ruling 1, 2026-11-25). An unusable review never does.
 */
export const awaitsClose = (state: SessionState): boolean =>
  Schema.is(AwaitingHandoff)(state) &&
  state.role === Roles.Reviewer &&
  passes(state.session, state.opId, state.outcome)

/**
 * The session awaits close and no gate review stands, so the gate review
 * is owed (client selection design, "When `review` may run"; dogfood-23
 * owner ruling 6): `review` runs on the current tree, and `close
 * --finished` is refused unless the owner waives the gate.
 */
export const gateOwed = (state: SessionState): boolean =>
  awaitsClose(state) &&
  Option.exists(openSessionOf(state), (session) =>
    Option.isNone(session.standingGate),
  )

/**
 * A review that asked for changes awaits its handoff and not every one
 * of its recorded findings is overruled, so `close --finished` is closed
 * to it (`close --unconverged`; v0.2.0 design, "The correction limit"). A
 * review with no `FindingsRecorded`, or with none recorded, qualifies.
 * With {@link awaitsClose} it splits every review that asked for changes:
 * exactly one of the two holds.
 */
export const awaitsUnconverged = (state: SessionState): boolean =>
  awaitsCorrection(state) && !awaitsClose(state)

/**
 * A review that asked for changes awaits its handoff and at least one of
 * its recorded findings is overruled, so `review` may run again on the
 * reviewed tree (design, "Closing after overrules"); since dogfood-56
 * (owner ruling 1), also when at least one of them has a settlement that
 * awaits a review. A settlement never makes the review pass, so the
 * schedule is left as it is.
 */
export const awaitsReReview = (state: SessionState): boolean =>
  Schema.is(AwaitingHandoff)(state) &&
  state.role === Roles.Reviewer &&
  Schema.is(ChangesRequested)(state.outcome) &&
  (someFindingOverruled(state.session, state.opId) ||
    someSettlementAwaited(state.session, state.opId))

/**
 * `review` runs after a usable implement or correct, again after a
 * review that asked for changes once one of its findings is overruled
 * (v0.2.0 design, "Closing after overrules") or has a settlement awaiting
 * a review (dogfood-56 ruling 1), and as the gate review
 * while the gate is owed ({@link gateOwed}; dogfood-23 owner ruling 6).
 */
export const reviewable = (state: SessionState): boolean =>
  awaitsReview(state) || awaitsReReview(state) || gateOwed(state)

/** Whether the awaited attempt is a review with an unusable outcome. */
const isUnusableReview = (awaiting: AwaitingHandoff): boolean =>
  awaiting.role === Roles.Reviewer && markerNoticed(awaiting.outcome)

/**
 * The verdict of a review's outcome: it succeeded, or it asked for
 * changes and every one of its recorded findings, at least one, is
 * overruled. Success and a request for changes are a review's usable
 * outcomes, so an outcome that passes is usable.
 */
const passes = (
  session: OpenSession,
  reviewOpId: OpId,
  outcome: StepOutcome,
): boolean =>
  Schema.is(Success)(outcome) ||
  (Schema.is(ChangesRequested)(outcome) &&
    everyFindingOverruled(session, reviewOpId))
