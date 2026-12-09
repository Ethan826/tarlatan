// A review its reviewer stopped (dogfood-32 ruling 4): when the incomplete
// marker, and nothing else, made it `Unclassified`, the owner is told the
// reason and how to complete the review. Dogfood-26's precedence stands:
// a signal, a malformed stream line, a usage limit, a refused model, any
// other unclean end, or a findings block that does not decode, decides
// the outcome first, and such a review gets no notice. The outcome and the
// log do not change. Program reads the marker and decodes the block
// (Format); this module decides from what they give.
import { Array as Arr, Option, Schema } from "effect"
import type { OpId } from "../domain/ids.ts"
import { Unclassified } from "../domain/outcomes.ts"
import { Roles } from "../domain/roles.ts"
import { BackUpToOpen, type BackUpTarget } from "../domain/session-commands.ts"
import { backUpTargets } from "./session-line-targets.ts"
import { type LineAttempt, type SessionLine } from "./session-line-model.ts"
import {
  type AttemptExit,
  type ClaudeDecoded,
  type CodexDecoded,
  type DecodedFindings,
  classifyAttempt,
  usable,
} from "./step-outcome.ts"

/**
 * A stopped review on the line: its operation and the back-up target that
 * restores the state before it.
 */
export interface StoppedReviewAt {
  readonly opId: OpId
  readonly target: BackUpTarget
}

/**
 * Whether a review whose final message holds the marker was stopped by
 * the marker alone: classified with `block`, its findings block decoded
 * without regard to the marker, it would be usable (`Success` or
 * `ChangesRequested`). So the client ran cleanly and the block decodes.
 */
export const stoppedByMarker = (
  exit: AttemptExit,
  client: ClaudeDecoded | CodexDecoded,
  block: DecodedFindings,
): boolean =>
  usable(
    Roles.Reviewer,
    classifyAttempt(Roles.Reviewer, exit, {
      client,
      findings: Option.some(block),
    }),
  )

/**
 * The latest of a session's back-up targets, the step a back-up to just
 * before the next attempt restores; the open when none is listed.
 */
export const latestBackUpTarget = (
  targets: ReadonlyArray<BackUpTarget>,
): BackUpTarget => Option.getOrElse(Arr.last(targets), () => new BackUpToOpen())

/**
 * The line's last attempt when it is a review recorded `Unclassified` and
 * the line's position still stands on it, with the latest back-up target
 * before it; none otherwise, so a later attempt or a back-up away from it
 * clears it. Whether the marker made it `Unclassified` is read from its
 * handoff by the caller.
 */
export const stoppedReviewAt = (
  line: SessionLine,
): Option.Option<StoppedReviewAt> =>
  Option.map(
    Option.filter(Arr.last(line.attempts), unclassifiedReviewOn(line)),
    stoppedOn(line),
  )

/** `attempt` with the line's latest back-up target. */
const stoppedOn =
  (line: SessionLine) =>
  (attempt: LineAttempt): StoppedReviewAt => ({
    opId: attempt.opId,
    target: latestBackUpTarget(backUpTargets(line)),
  })

/** Whether `attempt` is an `Unclassified` review the line stands on. */
const unclassifiedReviewOn =
  (line: SessionLine) =>
  (attempt: LineAttempt): boolean =>
    attempt.role === Roles.Reviewer &&
    Option.contains(line.position, attempt.opId) &&
    Option.exists(attempt.outcome, Schema.is(Unclassified))
