// The line a review prints after its result when its reviewer stopped it
// (dogfood-32 ruling 4): the review was recorded `Unclassified` because of
// the `Review incomplete:` marker in its final message, and of nothing
// else, as Features' `stoppedByMarker` decides from the client's end and
// the findings block read without the marker. The line holds the
// reviewer's reason, its first 300 characters, and the recovery for the
// review's kind; it goes to `AfterResult`, so it follows the result on
// stdout. Nothing is appended and the outcome is unchanged.
import { Effect, Option } from "effect"
import type { OpId } from "../domain/ids.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { BackUpTarget } from "../domain/session-commands.ts"
import {
  latestBackUpTarget,
  stoppedByMarker,
} from "../features/review-stopped.ts"
import type {
  AttemptExit,
  ClaudeDecoded,
  CodexDecoded,
} from "../features/step-outcome.ts"
import { decodeFindingsBlock } from "../format/findings.ts"
import {
  sessionReviewIncompleteLine,
  taskReviewIncompleteLine,
} from "../format/incomplete-notice.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { AfterResult } from "./after-result.ts"

/**
 * A finished attempt as the notice reads it: its role, how the leader
 * ended, the decoded client events and the final message as text, none
 * when it was not UTF-8.
 */
export interface FinishedReview {
  readonly role: Role
  readonly exit: AttemptExit
  readonly client: ClaudeDecoded | CodexDecoded
  readonly handoff: Option.Option<string>
}

/** What a session attempt's notice reads of its start. */
export interface ReviewStart {
  readonly intent: { readonly opId: OpId }
  readonly session: { readonly backUpTargets: ReadonlyArray<BackUpTarget> }
}

/** What a session attempt's notice reads of its close. */
export interface ClosedReview {
  readonly exit: AttemptExit
  readonly published: { readonly handoffText: Option.Option<string> }
}

/** What a task review's notice reads of its record's input. */
export interface TaskReviewInput {
  readonly files: { readonly opId: OpId }
  readonly taskPath: string
}

/**
 * The reviewer's reason when the marker alone made `review` `Unclassified`:
 * a reviewer's final message holds the marker outside code and quotes,
 * and {@link stoppedByMarker} holds for its block; none otherwise, for
 * every other role too.
 */
export const markerStoppedReason = (
  review: FinishedReview,
): Option.Option<string> =>
  Option.flatMap(reviewerHandoff(review), stoppedReason(review))

/**
 * After a session attempt of `role` started as `start` and closed as
 * `closed`: when it is a review its reviewer stopped, the line naming the
 * reason and the recovery, a back-up to the latest of the session's
 * back-up targets before the launch (the step before the review), goes
 * to {@link AfterResult}; otherwise nothing.
 */
export const sessionReviewNotice = (
  start: ReviewStart,
  role: Role,
  client: ClaudeDecoded | CodexDecoded,
  closed: ClosedReview,
) => {
  const { exit } = closed
  const handoff = closed.published.handoffText
  const target = latestBackUpTarget(start.session.backUpTargets)
  return noticeAfterResult(
    markerStoppedReason({ role, exit, client, handoff }),
    (reason) => sessionReviewIncompleteLine(start.intent.opId, reason, target),
  )
}

/**
 * After a task review of `input`'s task, whose reviewer ended as `ran`
 * with its events decoded as `client` and its final message `published`:
 * when its reviewer stopped it, the line naming the reason and the rerun
 * with `--include` goes to {@link AfterResult}; otherwise nothing.
 */
export const taskReviewNotice = (
  input: TaskReviewInput,
  ran: { readonly exit: AttemptExit },
  client: CodexDecoded,
  published: { readonly handoffBytes: Uint8Array },
) => {
  const { exit } = ran
  const { opId } = input.files
  const role = Roles.Reviewer
  const handoff = strictUtf8(published.handoffBytes)
  return noticeAfterResult(
    markerStoppedReason({ role, exit, client, handoff }),
    (reason) => taskReviewIncompleteLine(opId, reason, input.taskPath),
  )
}

/** The final message of a reviewer; none for any other role. */
const reviewerHandoff = (review: FinishedReview): Option.Option<string> =>
  Option.filter(review.handoff, () => review.role === Roles.Reviewer)

/** The marker's reason in `handoff` when the marker alone stopped `review`. */
const stoppedReason =
  (review: FinishedReview) =>
  (handoff: string): Option.Option<string> =>
    Option.filter(incompleteReason(handoff), () =>
      stoppedByMarker(review.exit, review.client, decodeFindingsBlock(handoff)),
    )

/** Adds `lineFor(reason)` to {@link AfterResult} when there is a reason. */
const noticeAfterResult = (
  reason: Option.Option<string>,
  lineFor: (reason: string) => string,
) =>
  Effect.flatMap(AfterResult, (after) =>
    Option.match(reason, {
      onNone: () => Effect.void,
      onSome: (given) => after.add(lineFor(given)),
    }),
  )
