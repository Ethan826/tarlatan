// The rules of the session's current tree (shared session record design,
// sections 1 to 3; dogfood-22 owner rulings 5, 6, 8 and 10): an edit made
// between steps and not logged is drift, a current tree never kept refuses
// the commands that compare with it, and a change needs something to log.
// Each judges only an observed snapshot, never an awaited one.
import { Array as Arr, Match, Option, Schema } from "effect"
import type { Revision } from "../domain/ids.ts"
import { CloseKinds, type SessionCommand } from "../domain/session.ts"
import { OpenNoAttempt, type SessionState } from "../domain/session-state.ts"
import { type Refusal, SnapshotRefused } from "./command-refusals.ts"
import {
  CurrentTreeUnknown,
  currentTreeUnknownNext,
  Drift,
  driftNext,
  driftPathsShown,
  NothingChanged,
} from "./command-refusals-drift.ts"
import {
  type CommandChecks,
  observedSnapshot,
  type Rule,
  type SnapshotCheck,
} from "./command-checks.ts"
import {
  awaitsClose,
  awaitsCorrection,
  awaitsUsable,
  openSessionOf,
  reviewable,
} from "./session-phases.ts"

/**
 * Whether the session's current tree is defined in `state` (design section
 * 1): `OpenNoAttempt` and a usable `AwaitingHandoff`. `tl change` runs in
 * exactly these states (design finding 1).
 */
export const hasCurrentTree = (state: SessionState): boolean =>
  Schema.is(OpenNoAttempt)(state) || awaitsUsable(state)

/**
 * `rule` judged only when `accepts` takes the state, so a command refused
 * for its state is not also refused for a tree it would never compare.
 */
export const inState =
  (accepts: (state: SessionState) => boolean, rule: Rule): Rule =>
  (state, checks) =>
    accepts(state) ? rule(state, checks) : Arr.empty()

/**
 * Refuses with `CurrentTreeUnknown` where the current tree is defined but
 * was never kept; judges nothing elsewhere. It reads the log alone.
 */
export const currentTreeKnown: Rule = (state) => unknownTreeRefusals(state)

/**
 * The drift rule (dogfood-22 owner ruling 5): outside `OpenNoAttempt` and a
 * usable `AwaitingHandoff` nothing; there `CurrentTreeUnknown` when the
 * current tree was never kept, nothing while the snapshot is awaited or
 * when it failed the raw checks (`SnapshotRefused` is another rule's), and
 * `Drift` when the observed snapshot's tree differs from the current tree.
 */
export const onCurrentTree: Rule = (state, checks) =>
  hasCurrentTree(state)
    ? Option.match(currentTreeIn(state), {
        onNone: () => unknownTreeRefusals(state),
        onSome: (current) => observedDrift(current, checks),
      })
    : Arr.empty()

/**
 * `tl change`'s last rule (design section 2): `NothingChanged` when the
 * observed snapshot passed the raw checks and equals the current tree;
 * nothing while it is awaited.
 */
export const somethingChanged: Rule = (state, checks) =>
  Option.match(
    Option.filter(
      Option.product(currentTreeIn(state), observedSnapshot(checks.snapshot)),
      ([current, snapshot]) =>
        snapshot.passedRawChecks && snapshot.tree === current,
    ),
    {
      onNone: () => Arr.empty(),
      onSome: ([current]) => [new NothingChanged({ tree: current })],
    },
  )

/**
 * The current tree `back-up` compares its admission snapshot with (design
 * section 3; dogfood-22 owner ruling 8): some only in `OpenNoAttempt` and a
 * usable `AwaitingHandoff`, with the tree known and no back-up held, since
 * a rerun restores a half-restored worktree. Program takes the snapshot only
 * then.
 */
export const backUpDriftTree = (state: SessionState): Option.Option<Revision> =>
  Option.filter(
    currentTreeIn(state),
    () =>
      hasCurrentTree(state) &&
      Option.isNone(
        Option.flatMap(openSessionOf(state), (open) => open.heldRestore),
      ),
  )

/**
 * The current tree a restore command's admission snapshot is compared
 * with: {@link backUpDriftTree} for `back-up`; none for `retry`, which
 * never checks drift (design section 3), and for every other command.
 */
export const restoreDriftTree = (
  command: SessionCommand,
  state: SessionState,
): Option.Option<Revision> =>
  Match.value(command).pipe(
    Match.tag("BackUp", () => backUpDriftTree(state)),
    Match.orElse(() => Option.none<Revision>()),
  )

/**
 * `back-up`'s drift rule, last of its rules judged in turn: where
 * {@link backUpDriftTree} names a tree, the observed snapshot must pass the
 * raw checks (`SnapshotRefused`) and equal it (`Drift`); nothing elsewhere,
 * an unknown current tree included, and nothing while awaited.
 */
export const backUpOnCurrentTree: Rule = (state, checks) =>
  Option.match(
    Option.product(backUpDriftTree(state), observedSnapshot(checks.snapshot)),
    {
      onNone: () => Arr.empty(),
      onSome: ([current, snapshot]) =>
        snapshot.passedRawChecks
          ? driftFrom(current, snapshot)
          : [new SnapshotRefused()],
    },
  )

/**
 * The reasons the log alone gives `command` for its current tree
 * (dogfood-22 owner ruling 6): for `implement`, `review`, `correct`,
 * `close --finished` and `change`, `CurrentTreeUnknown` when the command's
 * state rule passes and the tree was never kept; none for every other
 * command.
 */
export const currentTreeLogRefusals = (
  command: SessionCommand,
  state: SessionState,
): ReadonlyArray<Refusal> =>
  Option.exists(stateRuleOf(command), (accepts) => accepts(state))
    ? unknownTreeRefusals(state)
    : Arr.empty()

/**
 * `CurrentTreeUnknown` where the current tree is defined in `state` but was
 * never kept; none otherwise.
 */
const unknownTreeRefusals = (state: SessionState): ReadonlyArray<Refusal> =>
  hasCurrentTree(state) && Option.isNone(currentTreeIn(state))
    ? [new CurrentTreeUnknown({ next: currentTreeUnknownNext })]
    : Arr.empty()

/**
 * The state each drift-checking command accepts, none for a command that
 * does not check its current tree.
 */
const stateRuleOf = (
  command: SessionCommand,
): Option.Option<(state: SessionState) => boolean> =>
  Match.value(command).pipe(
    Match.tag("Implement", () => Option.some(Schema.is(OpenNoAttempt))),
    Match.tag("Review", () => Option.some(reviewable)),
    Match.tag("Correct", () => Option.some(awaitsCorrection)),
    Match.tag("LogChange", () => Option.some(hasCurrentTree)),
    Match.tag("SessionClose", (close) =>
      close.how === CloseKinds.Finished
        ? Option.some(awaitsClose)
        : Option.none(),
    ),
    Match.orElse(() => Option.none()),
  )

/** `Drift` from `current` for the observed snapshot; none while awaited. */
const observedDrift = (
  current: Revision,
  checks: CommandChecks,
): ReadonlyArray<Refusal> =>
  Option.match(observedSnapshot(checks.snapshot), {
    onNone: () => Arr.empty(),
    onSome: (snapshot) => driftFrom(current, snapshot),
  })

/** The open session's current tree as the fold set it. */
const currentTreeIn = (state: SessionState): Option.Option<Revision> =>
  Option.flatMap(openSessionOf(state), (session) => session.currentTree)

/**
 * `Drift` when `snapshot` passed the raw checks and its tree is not
 * `current`, with the first {@link driftPathsShown} paths and the count
 * beyond; none otherwise.
 */
const driftFrom = (
  current: Revision,
  snapshot: SnapshotCheck,
): ReadonlyArray<Refusal> =>
  snapshot.passedRawChecks && snapshot.tree !== current
    ? [
        new Drift({
          current,
          found: snapshot.tree,
          paths: Arr.take(snapshot.driftPaths, driftPathsShown),
          pathsBeyond: Math.max(
            0,
            Arr.length(snapshot.driftPaths) - driftPathsShown,
          ),
          next: driftNext,
        }),
      ]
    : Arr.empty()
