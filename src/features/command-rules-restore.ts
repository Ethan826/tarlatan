// The rules of the retry and back-up commands and of a held restore: which
// requests a hold lets through, and which kept trees a restore needs.
import { Array as Arr, Match, Option, Schema } from "effect"
import type { SessionCommand } from "../domain/session.ts"
import type { BackUp } from "../domain/session-commands.ts"
import {
  Interrupted,
  type RestoreRequest,
  type SessionAttempt,
  type SessionState,
} from "../domain/session-state.ts"
import { Refusal } from "./command-refusals.ts"
import { openSessionOf, openWithoutIncomplete } from "./session-phases.ts"
import { type CommandChecks, type Rule } from "./command-checks.ts"
import { attest, stateIs } from "./command-prerequisites.ts"
import {
  currentTreeKnown,
  currentTreeLogRefusals,
  hasCurrentTree,
} from "./command-rules-drift.ts"
import {
  sameTarget,
  noRequest,
  holdExemption,
} from "./command-rules-exemptions.ts"
import {
  closeGate,
  departureRefusals,
  editingRefusals,
  reviewNotOwed,
} from "./command-rules-gate.ts"
import { closeChecked, reviewChecked } from "./command-rules-checked.ts"
import {
  NoKeptStart,
  NoKeptTree,
  NotABackUpTarget,
  RestoreHeld,
} from "./command-refusals-restore.ts"

/** No reason to refuse: where {@link inTurn} starts. */
const noRefusal: ReadonlyArray<Refusal> = Arr.empty()

/**
 * `back-up`'s rules judged in turn before its worktree check (dogfood-8c
 * owner ruling 6), each reading only the log or the owner's options: the
 * hold, the state, the target and then `--attest` (owner finding F1 of
 * the correction).
 */
export const backUpBeforeWorktree = (backUp: BackUp): ReadonlyArray<Rule> => [
  heldFor(backUp),
  stateIs(openWithoutIncomplete),
  isBackUpTarget(backUp),
  attest,
]

/**
 * The reasons the rules refuse `command` for in `state` before its
 * worktree check is judged, from the log and the owner's options alone
 * (owner findings F1 of dogfood-8c and of its correction): for `back-up`,
 * the first of its hold, state, target and `--attest` rules to refuse,
 * which decides the command whatever the check would find, so Program
 * reports it before running a check that could fail to run. For `change`,
 * its state rule (`OpenNoAttempt` or a usable `AwaitingHandoff`), then
 * `CurrentTreeUnknown`, in turn: its whole phase 1 (dogfood-22 owner ruling
 * 10, correction finding 2), so a worktree check that fails never hides
 * `WrongState`. For `implement`, `review`, `correct` and `close
 * --finished`, `CurrentTreeUnknown` when the command's state rule passes
 * and the current tree was never kept (dogfood-22 owner ruling 6); for
 * `review`, also `NoReviewOwed` while a gate stands and no re-review applies
 * (review finding F2) and its flags' departure refusals, for `close`, its
 * gate rule (dogfood-23 owner rulings 20 and 21), for both then the check
 * gate's `CheckRequired`, from the log and the configuration that `checks`
 * carries (dogfood-27 ruling 2), and for `implement` and
 * `correct`, their `--client` and `--reason` refusals (dogfood-24 owner
 * ruling 7), each read from the log and the flags alone. None for every
 * other command, and none when those rules pass.
 */
export const logRefusals = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): ReadonlyArray<Refusal> =>
  Match.value(command).pipe(
    Match.tag("BackUp", (backUp) =>
      inTurn(backUpBeforeWorktree(backUp))(state, checks),
    ),
    Match.tag("LogChange", () =>
      inTurn([stateIs(hasCurrentTree), currentTreeKnown])(state, checks),
    ),
    Match.tag("Review", (review) => [
      ...reviewNotOwed(state),
      ...currentTreeLogRefusals(command, state),
      ...departureRefusals(review, state),
      ...reviewChecked(state, checks),
    ]),
    Match.tag("SessionClose", (close) => [
      ...currentTreeLogRefusals(command, state),
      ...closeGate(close)(state, checks),
      ...closeChecked(close)(state, checks),
    ]),
    Match.tag("Implement", "Correct", (launch) => [
      ...currentTreeLogRefusals(command, state),
      ...editingRefusals(launch, state),
    ]),
    Match.orElse(() => currentTreeLogRefusals(command, state)),
  )

/**
 * The rules judged in turn (dogfood-8c owner ruling 6, review I3): the
 * reasons of the first rule that refuses, so a later rule is judged only
 * once every rule before it passes and each refusal stands alone; none
 * when every rule passes.
 */
export const inTurn =
  (rules: ReadonlyArray<Rule>): Rule =>
  (state, checks) =>
    Arr.reduce(rules, noRefusal, (found, rule) =>
      Arr.isReadonlyArrayNonEmpty(found) ? found : rule(state, checks),
    )

/**
 * `back-up` needs its target's tree kept by ref, as the log's
 * `SnapshotKept` shows; Program passes it as `keptTarget` (dogfood-8c
 * owner ruling 5), otherwise `NoKeptTree`.
 */
export const treeKept =
  (backUp: BackUp): Rule =>
  (_state, checks) =>
    Option.isSome(checks.keptTarget)
      ? Arr.empty()
      : [new NoKeptTree({ target: backUp.target })]

/**
 * The rule refusing `command` with `RestoreHeld` while a restore holds the
 * session and does not exempt it.
 */
export const heldFor =
  (command: SessionCommand): Rule =>
  (state) =>
    holdRefusals(command, state)

/**
 * The `RestoreHeld` refusing `command` in `state` (dogfood-8b owner
 * ruling 5): the held request's, unless the hold lets `command` run;
 * none when no restore holds the session or none is open. Decided from
 * the log alone, so Program asks it before any observation that could
 * fail first (owner finding F1).
 */
export const holdRefusals = (
  command: SessionCommand,
  state: SessionState,
): ReadonlyArray<RestoreHeld> => heldRefusals(state, holdExemption(command))

/**
 * The `RestoreHeld` of the request holding the open session, unless `exempt`
 * accepts it.
 */
export const heldRefusals = (
  state: SessionState,
  exempt: (request: RestoreRequest) => boolean,
): ReadonlyArray<RestoreHeld> =>
  Option.match(
    Option.flatMap(openSessionOf(state), (session) => session.heldRestore),
    {
      onNone: () => Arr.empty(),
      onSome: (held) =>
        exempt(held.request)
          ? Arr.empty()
          : [new RestoreHeld({ request: held.request })],
    },
  )

/**
 * The refusal of a command outside {@link SessionCommand} while a restore
 * holds the open session (dogfood-8b owner ruling 5): `RestoreHeld`
 * naming the held request, whatever its kind; nothing when no restore
 * holds the session or none is open. `worktree create` asks it, so that
 * it names the hold rather than the worktree already recorded.
 */
export const restoreHeld = (state: SessionState): ReadonlyArray<RestoreHeld> =>
  heldRefusals(state, noRequest)

/**
 * The one ended attempt `retry` withdraws: in `Interrupted` with exactly
 * one incomplete attempt, which therefore has the owner's
 * `StepEndedByOwner`; none in any other state.
 */
export const retriedAttempt = (
  state: SessionState,
): Option.Option<SessionAttempt> =>
  Schema.is(Interrupted)(state) && Arr.length(state.incomplete) === 1
    ? Arr.head(state.incomplete)
    : Option.none()

/**
 * `retry` runs in `Interrupted` with exactly one ended attempt (dogfood-8b
 * owner ruling 7).
 */
export const retriable = (state: SessionState): boolean =>
  Option.isSome(retriedAttempt(state))

/**
 * `retry` needs the ended attempt's start tree kept by ref, as the log's
 * `SnapshotKept(KeptAtStart)` shows; Program passes it as `keptStart`.
 * Nothing to judge when there is no attempt to retry, where the state
 * rule refuses.
 */
export const startKept: Rule = (state, checks) =>
  Option.match(retriedAttempt(state), {
    onNone: () => Arr.empty(),
    onSome: (attempt) =>
      Option.isSome(checks.keptStart)
        ? Arr.empty()
        : [new NoKeptStart({ opId: attempt.intent.opId })],
  })

/**
 * `back-up`: the target is one of the open session's back-up targets, the
 * open or a usable finished attempt on the current line (dogfood-8c owner
 * rulings 4 and 6), otherwise `NotABackUpTarget`. Nothing to judge with
 * no session open, where the state rule refuses.
 */
const isBackUpTarget =
  (backUp: BackUp): Rule =>
  (state) =>
    Option.match(openSessionOf(state), {
      onNone: () => Arr.empty(),
      onSome: (session) =>
        Arr.some(session.backUpTargets, (target) =>
          sameTarget(target, backUp.target),
        )
          ? Arr.empty()
          : [new NotABackUpTarget({ target: backUp.target })],
    })
