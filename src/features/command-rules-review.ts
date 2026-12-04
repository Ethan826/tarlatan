// The rules of the review, correction, ruling, overrule, rounds and close
// commands: what a snapshot, a ruling or a finding must show.
import { Match, Option, Schema } from "effect"
import type { Revision } from "../domain/ids.ts"
import {
  CloseKinds,
  type SessionClose,
  type StepEnded,
} from "../domain/session.ts"
import { Interrupted, type SessionState } from "../domain/session-state.ts"
import {
  Refusal,
  SnapshotRefused,
  TreeChanged,
  stepEndedRefusals,
} from "./command-refusals.ts"
import {
  awaitsClose,
  awaitsReReview,
  awaitsReview,
  awaitsUnconverged,
  openSessionOf,
  openWithoutIncomplete,
} from "./session-phases.ts"
import { correctionLimit, usedEveryCorrection } from "./correction-limit.ts"
import { type Rule } from "./command-checks.ts"
import { attest, headOnBase, stateIs } from "./command-prerequisites.ts"
import {
  CorrectionsExhausted,
  CorrectionsRemain,
} from "./command-refusals-rounds.ts"
export {
  supersedable,
  overrulable,
  findingRefusals,
  exactLimit,
} from "./command-rules-rulings.ts"

/**
 * `review` runs after a usable implement or correct, or again after a
 * review that asked for changes once one of its findings is overruled
 * (v0.2.0 design, "Closing after overrules").
 */
export const reviewable = (state: SessionState): boolean =>
  awaitsReview(state) || awaitsReReview(state)

/**
 * The snapshot `review` needs: one that passes the raw checks after an
 * edit, and one on the reviewed tree when it reviews again after an
 * overrule, since nothing was edited in between.
 */
export const reviewSnapshot: Rule = (state, checks) =>
  awaitsReReview(state)
    ? onReviewedTree(state, checks)
    : snapshotPasses(state, checks)

/** A snapshot was taken and passed the raw checks. */
export const snapshotPasses: Rule = (_state, checks) =>
  Option.exists(checks.snapshot, (snapshot) => snapshot.passedRawChecks)
    ? []
    : [new SnapshotRefused()]

/**
 * The snapshot passed the raw checks and equals the tree the review was
 * given. With no session open the state rule alone refuses.
 */
export const onReviewedTree: Rule = (state, checks) =>
  Option.match(openSessionOf(state), {
    onNone: () => [],
    onSome: (session) =>
      Option.match(
        Option.filter(checks.snapshot, (snapshot) => snapshot.passedRawChecks),
        {
          onNone: () => [new SnapshotRefused()],
          onSome: (snapshot) => sameTree(session.reviewedTree, snapshot.tree),
        },
      ),
  })

/** Refuses when `current` is not the reviewed tree. */
export const sameTree = (
  reviewed: Option.Option<Revision>,
  current: Revision,
): ReadonlyArray<Refusal> =>
  Option.contains(reviewed, current)
    ? []
    : [new TreeChanged({ reviewed, current })]

/**
 * Refuses once the session has used its corrections, up to its
 * {@link correctionLimit}.
 */
export const correctionsLeft: Rule = (state) =>
  Option.match(Option.filter(openSessionOf(state), usedEveryCorrection), {
    onNone: () => [],
    onSome: (session) => [
      new CorrectionsExhausted({
        corrections: session.corrections,
        limit: correctionLimit(session),
      }),
    ],
  })

/**
 * `close --unconverged`: refuses while the session's corrections are
 * below its {@link correctionLimit}. Nothing to judge with no session
 * open, where the state rule alone refuses.
 */
export const correctionsReached: Rule = (state) =>
  Option.match(
    Option.filter(
      openSessionOf(state),
      (session) => !usedEveryCorrection(session),
    ),
    {
      onNone: () => [],
      onSome: (session) => [
        new CorrectionsRemain({
          corrections: session.corrections,
          limit: correctionLimit(session),
        }),
      ],
    },
  )

/** `step-ended`'s own rule; see `stepEndedRefusals`. */
export const attestable =
  (ended: StepEnded): Rule =>
  (state) =>
    stepEndedRefusals(ended, state)

/**
 * The close rules for one kind of close. `--unconverged` (v0.2.0 design,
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
      attest,
      headOnBase,
      onReviewedTree,
    ]),
    Match.when(CloseKinds.Unconverged, () => [
      stateIs(awaitsUnconverged),
      correctionsReached,
    ]),
    Match.exhaustive,
  )
