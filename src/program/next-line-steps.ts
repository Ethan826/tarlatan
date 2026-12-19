// The Codex reviewer's own steps around a line's rules, as `next` observes
// them (dogfood-28 rulings 2 and 3): `review` with Codex as its client,
// on a review the schedule names (F1 of correction 4), and `task
// review`. Before the rules, the review pin, as `codexReviewer.verified`
// and the task review check it; after them, the Codex home and login,
// judged on the one read-only reading `next` makes, and only on a line
// whose pin and rules pass
// (features/next-phases.ts; F1 of correction 3). A `review` its log phase
// refuses stops there, before its reviewer's checks; `task review`
// checks its pin before even its hold. `correct` after an unusable review
// has one step before its rules: its read of that review's handoff, which
// fails the command when it fails (F2 of review mxgu14uj-is0agc).
import { Boolean as Bool, Match, Option, Result } from "effect"
import type { CodexPinSettings } from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { memberName } from "../domain/member-name.ts"
import type { SessionCommand } from "../domain/session.ts"
import {
  type LineSteps,
  noSteps,
  reviewerPinRefusals,
} from "../features/next-phases.ts"
import { scheduledReviewOf } from "../features/review-schedule.ts"
import { StateFileFailed } from "../runtime/state-file-failure.ts"
import { logPhaseRefuses, type Observed, providerOf } from "./next-checks.ts"

/**
 * What the Codex reviewer's steps are judged with: the configured client
 * pins, the owner's accepted Codex versions (dogfood-29 ruling 4) and the
 * configured Codex model (dogfood-31), and the observations below.
 */
export interface ReviewerReads extends CodexPinSettings {
  /** What `status` and the integrity reads observed. */
  readonly observed: Observed
  /**
   * Judges the Codex home and login step over `next`'s one reading of the
   * home (`reviewerHomeRefusals`), giving its refusal tags; called only on
   * a line that reaches that step (F1 of correction 3).
   */
  readonly reviewerHome: () => ReadonlyArray<string>
}

/**
 * The steps of `command`'s own around its rules (see the module comment):
 * the Codex reviewer's for `task review` using Codex and for `review` with
 * Codex as its client whose log phase passes; none for any other command.
 */
export const lineStepsFor =
  (reads: ReviewerReads) =>
  (command: SessionCommand): LineSteps =>
    Match.value(command).pipe(
      Match.tag("TaskReview", () =>
        reads.observed.taskReviewer === Clients.Codex
          ? codexSteps(reads)
          : noSteps,
      ),
      Match.tag("Review", () =>
        Bool.match(codexReviewing(command, reads.observed), {
          onFalse: () => noSteps,
          onTrue: () => codexSteps(reads),
        }),
      ),
      Match.tag("Correct", () => stoppedReadSteps(command, reads.observed)),
      Match.orElse(() => noSteps),
    )

/**
 * `correct`'s read of the awaited unusable review's handoff, a step before
 * its rules (F2 of review mxgu14uj-is0agc): where its log phase passes and
 * that read failed for a reason other than a missing file, the command
 * fails with the read's failure, which the line names by its tag; no step
 * otherwise.
 */
const stoppedReadSteps = (
  command: SessionCommand,
  observed: Observed,
): LineSteps =>
  Option.match(Result.getFailure(observed.status.stoppedReview), {
    onNone: () => noSteps,
    onSome: (failure) =>
      Bool.match(logPhaseRefuses(command, observed), {
        onFalse: () => ({
          ...noSteps,
          before: [memberName([StateFileFailed], failure)],
        }),
        onTrue: () => noSteps,
      }),
  })

/** The Codex reviewer's steps: its pin before, its home and login after. */
const codexSteps = (reads: ReviewerReads): LineSteps => ({
  before: reviewerPinRefusals({
    pins: reads.pins,
    acceptedPins: reads.acceptedPins,
    models: reads.models,
  }),
  after: reads.reviewerHome,
})

/**
 * Whether `review` is a review the schedule names (`scheduledReviewOf`),
 * launches Codex, the client its flags or the schedule choose
 * (`providerOf`), and its log phase passes. With no review scheduled the
 * line keeps its rules' reasons (inventory #13, left to the v0.4 design;
 * F1 of correction 4).
 */
const codexReviewing = (command: SessionCommand, observed: Observed) =>
  Option.isSome(scheduledReviewOf(observed.state)) &&
  providerOf(command, observed.state, observed.taskReviewer) ===
    Clients.Codex &&
  !logPhaseRefuses(command, observed)
