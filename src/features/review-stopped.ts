// A review its reviewer stopped (dogfood-32 ruling 4): when its final
// message holds the incomplete marker, the owner is told the reason and how
// to complete the review. Since owner ruling R8 of dogfood-33 the notice
// and the kept findings follow the marker, not the outcome: a review
// recorded `Unclassified`, `Crashed`, `RateLimited` or `MaxTurns` gets them
// alike (R5 had already let a malformed stream line, a non-zero exit or an
// undecodable block through, but left a signal, a usage limit or max
// turns, which decide the outcome first, without them). Dogfood-26's
// precedence still decides the recorded outcome; only a usable outcome,
// which a marked review cannot get, is left out (a release before 0.3.19 may
// have given one to a marker it did not recognize). The outcome and the log
// do not change. Program reads the marker (Format).
import { Array as Arr, Option } from "effect"
import type { OpId } from "../domain/ids.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import { Roles } from "../domain/roles.ts"
import { BackUpToOpen, type BackUpTarget } from "../domain/session-commands.ts"
import { backUpTargets } from "./session-line-targets.ts"
import { type LineAttempt, type SessionLine } from "./session-line-model.ts"
import { usable } from "./step-outcome.ts"

/**
 * A stopped review on the line: its operation and the back-up target that
 * restores the state before it.
 */
export interface StoppedReviewAt {
  readonly opId: OpId
  readonly target: BackUpTarget
}

/**
 * Whether a review whose final message holds the marker outside fences
 * gets the incomplete notice and keeps its findings (owner ruling R8
 * of dogfood-33): whatever unusable `outcome` it was recorded, so
 * `Unclassified`, `Crashed`, `RateLimited` and `MaxTurns` alike. A usable
 * review (`Success`, `ChangesRequested`) gets neither: this release gives
 * no such outcome to a marked review, whose findings are malformed.
 */
export const markerNoticed = (outcome: StepOutcome): boolean =>
  !usable(Roles.Reviewer, outcome)

/**
 * The latest of a session's back-up targets, the step a back-up to just
 * before the next attempt restores; the open when none is listed.
 */
export const latestBackUpTarget = (
  targets: ReadonlyArray<BackUpTarget>,
): BackUpTarget => Option.getOrElse(Arr.last(targets), () => new BackUpToOpen())

/**
 * The line's last attempt when it is a finished review whose outcome
 * {@link markerNoticed} holds for (owner ruling R8) and the line's
 * position still stands on it, with the latest back-up target before it;
 * none otherwise, so a later attempt or a back-up away from it clears it.
 * Whether its final message holds the marker is read from its handoff by
 * the caller.
 */
export const stoppedReviewAt = (
  line: SessionLine,
): Option.Option<StoppedReviewAt> =>
  Option.map(
    Option.filter(Arr.last(line.attempts), noticedReviewOn(line)),
    stoppedOn(line),
  )

/** `attempt` with the line's latest back-up target. */
const stoppedOn =
  (line: SessionLine) =>
  (attempt: LineAttempt): StoppedReviewAt => ({
    opId: attempt.opId,
    target: latestBackUpTarget(backUpTargets(line)),
  })

/**
 * Whether `attempt` is a review the line stands on, finished with an
 * outcome {@link markerNoticed} holds for.
 */
const noticedReviewOn =
  (line: SessionLine) =>
  (attempt: LineAttempt): boolean =>
    attempt.role === Roles.Reviewer &&
    Option.contains(line.position, attempt.opId) &&
    Option.exists(attempt.outcome, markerNoticed)
