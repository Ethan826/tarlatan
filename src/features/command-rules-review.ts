// The rules of the review, correction, ruling, overrule, rounds and close
// commands: what a snapshot, a ruling or a finding must show.
import { Array as Arr, Match, Option, Schema } from "effect"
import type { Revision } from "../domain/ids.ts"
import {
  CloseKinds,
  type SessionClose,
  type StepEnded,
} from "../domain/session.ts"
import { Interrupted, type OpenSession } from "../domain/session-state.ts"
import { acceptedTreesOf } from "./accepted-set.ts"
import {
  Refusal,
  SnapshotRefused,
  TreeChanged,
  stepEndedRefusals,
} from "./command-refusals.ts"
import {
  awaitsClose,
  awaitsReReview,
  awaitsUnconverged,
  gateOwed,
  openSessionOf,
  openWithoutIncomplete,
} from "./session-phases.ts"
import { closeGate } from "./command-rules-gate.ts"
import { closeChecked } from "./command-rules-checked.ts"
import { correctionLimit, usedEveryCorrection } from "./correction-limit.ts"
import { observedSnapshot, type Rule } from "./command-checks.ts"
import { attest, headOnBase, stateIs } from "./command-prerequisites.ts"
import {
  CorrectionsExhausted,
  CorrectionsRemain,
} from "./command-refusals-rounds.ts"
import { inState, onCurrentTree } from "./command-rules-drift.ts"

/**
 * The snapshot `review` needs: one that passes the raw checks after an
 * edit, and one in the accepted set when it reviews again after a review
 * that asked for changes, once one of its findings is overruled or has a
 * settlement that awaits a review (design section 5; dogfood-25 owner
 * ruling 3; dogfood-56 ruling 1), so a change logged since the review is
 * reviewed rather than refused. The gate review owed after a passing
 * review takes the rule of a review after an edit even when it also
 * follows an overrule (client selection design, F1; dogfood-23 owner
 * ruling 6); a settlement alone never lets `review` run after a passing
 * review (dogfood-57 ruling 3). `onCurrentTree` still refuses an edit that
 * was not logged.
 */
export const reviewSnapshot: Rule = (state, checks) =>
  awaitsReReview(state) && !gateOwed(state)
    ? onAcceptedTree(state, checks)
    : snapshotPasses(state, checks)

/**
 * The observed snapshot passed the raw checks and its tree is in the
 * session's accepted set, `acceptedTreesOf` (design section 5; dogfood-25
 * owner ruling 1): the reviewed tree, or one that changes logged since the
 * review reached from it; else `TreeChanged`, naming the reviewed tree.
 * The set comes from the state, so `next` and every command judge alike
 * (coordinator ruling R1). With no session open the state rule alone
 * refuses; while the snapshot is awaited nothing is judged (dogfood-22
 * owner ruling 6), since the command judges it again once taken. Drift is
 * `onCurrentTree`'s.
 */
export const onAcceptedTree: Rule = (state, checks) =>
  Option.match(
    Option.product(openSessionOf(state), observedSnapshot(checks.snapshot)),
    {
      onNone: () => Arr.empty(),
      onSome: ([session, snapshot]) =>
        snapshot.passedRawChecks
          ? acceptedTree(session, snapshot.tree)
          : [new SnapshotRefused()],
    },
  )

/**
 * The observed snapshot passed the raw checks; nothing is judged while it is
 * awaited (dogfood-22 owner ruling 6).
 */
export const snapshotPasses: Rule = (_state, checks) =>
  Option.exists(
    observedSnapshot(checks.snapshot),
    (snapshot) => !snapshot.passedRawChecks,
  )
    ? [new SnapshotRefused()]
    : Arr.empty()

/**
 * Refuses once the session has used its corrections, up to its
 * {@link correctionLimit}.
 */
export const correctionsLeft: Rule = (state) =>
  Option.match(Option.filter(openSessionOf(state), usedEveryCorrection), {
    onNone: () => Arr.empty(),
    onSome: (session) => [
      new CorrectionsExhausted({
        corrections: session.corrections,
        limit: correctionLimit(session),
      }),
    ],
  })

/** `step-ended`'s own rule; see `stepEndedRefusals`. */
export const attestable =
  (ended: StepEnded): Rule =>
  (state) =>
    stepEndedRefusals(ended, state)

/**
 * The close rules for one kind of close. `--finished` judges the gate
 * right after its state (dogfood-23 owner rulings 7 and 20), so a gate
 * owed and a current tree never kept are listed together, in this
 * order, and the check gate right after it (dogfood-27 ruling 1), which
 * `--without-gate` does not skip. `--unconverged` (v0.2.0 design,
 * "The correction limit") needs a review that asked for changes awaiting
 * its handoff with not every recorded finding overruled, and the
 * session's corrections at its limit; like `--abandoned` it needs no
 * attestation and no HEAD.
 */
export const closeRules = (close: SessionClose): ReadonlyArray<Rule> =>
  Match.value(close.how).pipe(
    Match.when(CloseKinds.Abandoned, () => [stateIs(openWithoutIncomplete)]),
    Match.when(CloseKinds.Interrupted, () => [stateIs(Schema.is(Interrupted))]),
    Match.when(CloseKinds.Finished, () => [
      stateIs(awaitsClose),
      closeGate(close),
      closeChecked(close),
      attest,
      headOnBase,
      onAcceptedTree,
      inState(awaitsClose, onCurrentTree),
    ]),
    Match.when(CloseKinds.Unconverged, () => [
      stateIs(awaitsUnconverged),
      correctionsReached,
    ]),
    Match.exhaustive,
  )

/** Refuses when `current` is not in `session`'s accepted set. */
const acceptedTree = (
  session: OpenSession,
  current: Revision,
): ReadonlyArray<Refusal> =>
  Arr.contains(acceptedTreesOf(session), current)
    ? Arr.empty()
    : [new TreeChanged({ reviewed: session.reviewedTree, current })]

/**
 * `close --unconverged`: refuses while the session's corrections are
 * below its {@link correctionLimit}. Nothing to judge with no session
 * open, where the state rule alone refuses.
 */
const correctionsReached: Rule = (state) =>
  Option.match(
    Option.filter(
      openSessionOf(state),
      (session) => !usedEveryCorrection(session),
    ),
    {
      onNone: () => Arr.empty(),
      onSome: (session) => [
        new CorrectionsRemain({
          corrections: session.corrections,
          limit: correctionLimit(session),
        }),
      ],
    },
  )
