// The rows of the prerequisite matrix for the commands that launch a client:
// `implement`, `review` and `correct`, in the order their reasons are
// reported. Apart from command-rules-matrix.ts so each stays short.
import { Match, Schema } from "effect"
import type { Correct, Implement, Review } from "../domain/session.ts"
import { OpenNoAttempt } from "../domain/session-state.ts"
import { reviewable } from "./session-phases.ts"
import { type Rule } from "./command-checks.ts"
import { correctOnCurrentTree, correctState } from "./command-rules-correct.ts"
import { handoff, launch, lock, stateIs } from "./command-prerequisites.ts"
import { inState, onCurrentTree } from "./command-rules-drift.ts"
import { heldFor } from "./command-rules-restore.ts"
import {
  correctionsLeft,
  onAcceptedTree,
  reviewSnapshot,
  snapshotPasses,
} from "./command-rules-review.ts"
import { departure, editingClient, reviewState } from "./command-rules-gate.ts"
import { reviewChecked } from "./command-rules-checked.ts"

/** The rules of the commands that launch a client. */
export const attemptRules = (
  command: Implement | Review | Correct,
): ReadonlyArray<Rule> =>
  Match.value(command).pipe(
    Match.tag("Implement", implementRules),
    Match.tag("Review", reviewRules),
    Match.tag("Correct", (correct) => [
      lock,
      heldFor(command),
      correctState,
      editingClient(correct),
      correctionsLeft,
      ...launch,
      ...handoff,
      onAcceptedTree,
      correctOnCurrentTree,
    ]),
    Match.exhaustive,
  )

/**
 * `review`'s rules: the lock, the hold, its state, its flags' departure,
 * then the check gate (dogfood-27 ruling 1: every kind of review, the owed
 * gate included, and `--waive` does not skip it), the launch's and the
 * handoff's, and its snapshot equal to the current tree.
 */
const reviewRules = (review: Review): ReadonlyArray<Rule> => [
  lock,
  heldFor(review),
  reviewState,
  departure(review),
  reviewChecked,
  ...launch,
  ...handoff,
  reviewSnapshot,
  inState(reviewable, onCurrentTree),
]

/**
 * `implement`'s rules: its client flags (dogfood-24 owner ruling 7), the
 * launch's, then its start snapshot passing the raw checks and equal to
 * the current tree (dogfood-22 owner rulings 5 and 8).
 */
const implementRules = (command: Implement): ReadonlyArray<Rule> => [
  lock,
  heldFor(command),
  stateIs(Schema.is(OpenNoAttempt)),
  editingClient(command),
  ...launch,
  snapshotPasses,
  inState(Schema.is(OpenNoAttempt), onCurrentTree),
]
