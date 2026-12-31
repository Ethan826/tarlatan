// The rules of the schedule and the gate (client selection design,
// "Launch", "When `review` may run" and "The gate at close"; dogfood-23
// owner rulings 4, 6, 7, 20 and 21; dogfood-24 owner rulings 6 and 7):
// `review`'s state with the gate owed or standing, its departure from the
// schedule the session's policy gives, `implement`'s and `correct`'s
// client, and `close --finished`'s gate. Each reads the log and the
// command's flags alone, so Program judges them before any observation and
// stages nothing on a refusal.
import { Array as Arr, Option, Schema } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { type ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import type { ClientChoice } from "../domain/client-events.ts"
import type { Client } from "../domain/clients.ts"
import {
  CloseKinds,
  type Correct,
  Implement,
  type Review,
  type SessionClose,
} from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import { type Refusal, WrongState } from "./command-refusals.ts"
import {
  DepartureNeedsReason,
  GateReviewOwed,
  NoDeparture,
  NoGateOwed,
  NoReviewedTree,
  NoReviewOwed,
  noReviewOwedNext,
} from "./command-refusals-gate.ts"
import type { Rule } from "./command-checks.ts"
import {
  awaitsClose,
  gateOwed,
  openSessionOf,
  reviewable,
} from "./session-phases.ts"
import {
  departs,
  policyOf,
  recordedChoice,
  type ReviewChoice,
  reviewChoiceOf,
} from "./review-schedule.ts"

/** The schedule a launch reads; see review-schedule.ts. */
export {
  chosenReview,
  departs,
  recordedChoice,
  type ReviewChoice,
  reviewChoiceOf,
  type ReviewChoices,
  scheduledReview,
  scheduledReviewOf,
} from "./review-schedule.ts"

/**
 * Why `review`'s flags are refused in `state` (dogfood-23 owner rulings 4
 * and 21): a departure from the schedule the session's policy gives
 * (dogfood-24 owner ruling 6) with no reason, or with a reason that is not
 * a `ChangeNote` (`DepartureNeedsReason`), a reason with no departure
 * (`NoDeparture`), and `since-last` with no usable review on the current
 * line (`NoReviewedTree`); none when the flags hold. With no session open
 * only the state rule refuses for the session.
 */
export const departureRefusals = (
  review: Review,
  state: SessionState,
): ReadonlyArray<Refusal> => {
  const { scheduled, chosen } = reviewChoiceOf(review, state)
  return [
    ...reasonRefusals(review.reason, departs(chosen, scheduled), scheduled),
    ...baseRefusals(chosen.scope, state),
  ]
}

/** {@link departureRefusals} as one rule of `review`. */
export const departure =
  (review: Review): Rule =>
  (state) =>
    departureRefusals(review, state)

/** An editing launch's scheduled editor and the one its flags choose. */
export interface EditingChoice {
  readonly scheduled: Client
  readonly chosen: Client
}

/**
 * The editor of `command` in `state` (Codex editing design, "Lifting the
 * refusal"): scheduled, the session's recorded implementer for
 * `implement` and corrector for `correct` (dogfood-24 owner ruling 7);
 * chosen, the `--client` given, else the scheduled one.
 */
export const editingChoiceOf = (
  command: Implement | Correct,
  state: SessionState,
): EditingChoice => {
  const scheduled = scheduledEditorOf(command, state)
  return {
    scheduled,
    chosen: Option.getOrElse(command.client, () => scheduled),
  }
}

/**
 * Why `implement`'s or `correct`'s `--client` and `--reason` are refused
 * (Codex editing design, "Lifting the refusal"; dogfood-24 owner ruling
 * 7), as `review`'s departure: a `--client` other than the scheduled
 * editor departs and needs a reason that is a `ChangeNote`
 * (`DepartureNeedsReason`, the schedule's client with no scope); a reason
 * with no departure is `NoDeparture`. None when the flags hold. Judged
 * from the log and the flags alone, before anything is staged.
 */
export const editingRefusals = (
  command: Implement | Correct,
  state: SessionState,
): ReadonlyArray<Refusal> => {
  const { scheduled, chosen } = editingChoiceOf(command, state)
  return reasonRefusalsFor(
    command.reason,
    chosen !== scheduled,
    editorChoice(scheduled),
  )
}

/** {@link editingRefusals} as one rule of `implement` or `correct`. */
export const editingClient =
  (command: Implement | Correct): Rule =>
  (state) =>
    editingRefusals(command, state)

/** An editor as the log records a choice: its client, no scope. */
export const editorChoice = (client: Client): ClientChoice => ({
  client,
  scope: Option.none(),
})

/** The session's recorded editor of `command`'s role in `state`. */
const scheduledEditorOf = (
  command: Implement | Correct,
  state: SessionState,
): Client =>
  Schema.is(Implement)(command)
    ? policyOf(state).implementer
    : policyOf(state).corrector

/** The one `NoReviewOwed`, naming close. */
const noReviewOwed = new NoReviewOwed({ next: noReviewOwedNext })

/**
 * `review`'s state rule (dogfood-23 owner ruling 6): it runs where
 * {@link features/session-phases!reviewable} holds; while the session
 * awaits close with a gate review standing it is refused with
 * `NoReviewOwed`; in every other state with `WrongState`.
 */
export const reviewState: Rule = (state) =>
  reviewable(state)
    ? Arr.empty()
    : awaitsClose(state)
      ? [noReviewOwed]
      : [new WrongState({ state })]

/**
 * `NoReviewOwed` from the log alone (review finding F2): when the session
 * awaits close, a gate review stands and no re-review after an overrule
 * applies (a settlement alone never allows one while the session awaits
 * close: dogfood-56 ruling 1; dogfood-57 ruling 3), so Program reports it
 * before any observation,
 * such as Codex's pin check, could fail first. None in every other state;
 * `WrongState` stays with the rest of the state rule.
 */
export const reviewNotOwed = (state: SessionState): ReadonlyArray<Refusal> =>
  awaitsClose(state) && !reviewable(state) ? [noReviewOwed] : Arr.empty()

/**
 * `close`'s gate rule (dogfood-23 owner rulings 7 and 20): for a finished
 * close that awaits close, `GateReviewOwed` naming the gate client of the
 * session's policy (dogfood-24 owner ruling 6) while no gate review
 * stands, or with `--without-gate` `NoGateOwed` while one stands; nothing
 * for any other close or state.
 */
export const closeGate =
  (close: SessionClose): Rule =>
  (state) =>
    close.how === CloseKinds.Finished && awaitsClose(state)
      ? gateRefusals(close.withoutGate, gateOwed(state), state)
      : Arr.empty()

/** The gate's refusal with or without the waiver, as the gate is owed. */
const gateRefusals = (
  withoutGate: boolean,
  owed: boolean,
  state: SessionState,
): ReadonlyArray<Refusal> =>
  withoutGate
    ? owed
      ? Arr.empty()
      : [new NoGateOwed()]
    : owed
      ? [new GateReviewOwed({ gate: policyOf(state).review.gate })]
      : Arr.empty()

/**
 * A departure needs a reason, and a reason needs a departure. The reason
 * must be a `ChangeNote` (dogfood-23 owner ruling 3): the facade decodes it
 * so, but a `Review` built in code holds any text, and a blank, multi-line
 * or overlong one is no reason, refused here before anything is staged or
 * admitted rather than when batch I builds `ClientChosen` (correction
 * finding F6).
 */
const reasonRefusals = (
  reason: Option.Option<string>,
  departed: boolean,
  scheduled: ReviewChoice,
): ReadonlyArray<Refusal> =>
  reasonRefusalsFor(reason, departed, recordedChoice(scheduled))

/** {@link reasonRefusals} with the schedule as the log records it. */
const reasonRefusalsFor = (
  reason: Option.Option<string>,
  departed: boolean,
  scheduled: ClientChoice,
): ReadonlyArray<Refusal> =>
  departed
    ? Option.exists(reason, isChangeNote)
      ? Arr.empty()
      : [new DepartureNeedsReason({ scheduled })]
    : Option.isSome(reason)
      ? [new NoDeparture()]
      : Arr.empty()

/** Whether a reason is a note `tl change` would accept. */
const isChangeNote = Schema.is(ChangeNote)

/** `since-last` needs a usable review on the open session's current line. */
const baseRefusals = (
  scope: ReviewScope,
  state: SessionState,
): ReadonlyArray<Refusal> =>
  scope === ReviewScopes.SinceLast &&
  Option.exists(openSessionOf(state), (session) =>
    Option.isNone(session.lastReview),
  )
    ? [new NoReviewedTree()]
    : Arr.empty()
