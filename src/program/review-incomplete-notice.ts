// The line a review prints after its result when its reviewer stopped it
// (dogfood-32 ruling 4): its final message holds the `Review incomplete:`
// marker outside fences and quotes. Since owner ruling R8 of dogfood-33 the
// marker decides, not the outcome: a review recorded `Unclassified`,
// `Crashed`, `RateLimited` or `MaxTurns` gets the line alike, as Features'
// `markerNoticed` says (a usable outcome cannot hold the marker), and a
// run with no final message gets none.
// The line holds the reviewer's reason, its first 300 characters, the file
// that keeps the findings it reported (review-incomplete-findings.ts, owner
// ruling R3 of dogfood-33) or that it left none, and the recovery for the
// review's kind; it goes to `AfterResult`, so it follows the result on
// stdout. Nothing is appended and the outcome is unchanged.
import { Effect, Option } from "effect"
import type { OpId } from "../domain/ids.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { BackUpTarget } from "../domain/session-commands.ts"
import {
  latestBackUpTarget,
  markerNoticed,
} from "../features/review-stopped.ts"
import {
  sessionReviewIncompleteLine,
  taskReviewIncompleteLine,
} from "../format/incomplete-notice.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { AfterResult } from "./after-result.ts"
import {
  keptIncompleteFindings,
  type PrivatePublisher,
} from "./review-incomplete-findings.ts"

/**
 * A finished attempt as the notice reads it: its role, its recorded
 * outcome and the final message as text, none when it was not UTF-8.
 */
export interface FinishedReview {
  readonly role: Role
  readonly outcome: StepOutcome
  readonly handoff: Option.Option<string>
}

/** What a notice writes the incomplete-findings file with. */
export interface NoticeContext {
  readonly capabilities: { readonly stateFiles: PrivatePublisher }
}

/** What a session attempt's notice reads of its start. */
export interface ReviewStart {
  readonly intent: { readonly opId: OpId }
  readonly session: { readonly backUpTargets: ReadonlyArray<BackUpTarget> }
}

/** What a session attempt's notice reads of its close. */
export interface ClosedReview {
  readonly files: { readonly incompleteFindings: string }
  readonly published: { readonly handoffText: Option.Option<string> }
}

/** What a task review's notice reads of its record's input. */
export interface TaskReviewInput {
  readonly files: { readonly opId: OpId; readonly incompleteFindings: string }
  readonly taskPath: string
}

/**
 * The reviewer's reason when `review` gets the notice: a reviewer's final
 * message holds the marker outside code and quotes, and
 * {@link markerNoticed} holds for its recorded outcome, any unusable one
 * (owner ruling R8); none otherwise, for every other role too.
 */
export const markerStoppedReason = (
  review: FinishedReview,
): Option.Option<string> =>
  Option.flatMap(reviewerHandoff(review), stoppedReason(review))

/**
 * After a session attempt of `plan.role` started as `start`, recorded
 * `outcome`, and closed as `closed`: when it is a review its reviewer
 * stopped, the findings it reported are kept in
 * `closed.files.incompleteFindings` through the context's state files,
 * and the line naming the reason, that file (or that it left none) and
 * the recovery, a back-up to the latest of the session's back-up targets
 * before the launch (the step before the review), goes to
 * {@link AfterResult}; otherwise nothing.
 */
export const sessionReviewNotice = (
  context: NoticeContext,
  start: ReviewStart,
  plan: { readonly role: Role },
  outcome: StepOutcome,
  closed: ClosedReview,
) => {
  const { role } = plan
  const handoff = closed.published.handoffText
  const target = latestBackUpTarget(start.session.backUpTargets)
  const { opId } = start.intent
  return noticeAfterResult(
    markerStoppedReason({ role, outcome, handoff }),
    keptIn(context, handoff, closed.files.incompleteFindings, opId),
    (reason, file) => sessionReviewIncompleteLine(opId, reason, target, file),
  )
}

/**
 * After a task review of `input`'s task, recorded `outcome`, with its
 * final message `published`:
 * when its reviewer stopped it, the findings it reported are kept in
 * `input.files.incompleteFindings` through the context's state files,
 * and the line naming the reason, that file (or that it left none) and
 * the rerun with `--include` goes to {@link AfterResult}; otherwise
 * nothing.
 */
export const taskReviewNotice = (
  context: NoticeContext,
  input: TaskReviewInput,
  outcome: StepOutcome,
  published: { readonly handoffBytes: Uint8Array },
) => {
  const { opId } = input.files
  const role = Roles.Reviewer
  const handoff = strictUtf8(published.handoffBytes)
  return noticeAfterResult(
    markerStoppedReason({ role, outcome, handoff }),
    keptIn(context, handoff, input.files.incompleteFindings, opId),
    (reason, file) =>
      taskReviewIncompleteLine(opId, reason, input.taskPath, file),
  )
}

/** The final message of a reviewer; none for any other role. */
const reviewerHandoff = (review: FinishedReview): Option.Option<string> =>
  Option.filter(review.handoff, () => review.role === Roles.Reviewer)

/** The marker's reason in `handoff` when `review` gets the notice. */
const stoppedReason =
  (review: FinishedReview) =>
  (handoff: string): Option.Option<string> =>
    Option.filter(incompleteReason(handoff), () =>
      markerNoticed(review.outcome),
    )

/**
 * The stopgap's write for a stopped review: the findings `handoff`
 * reported kept at `path` with `opId`'s qualified ids, giving the path, or
 * none when there are none.
 */
const keptIn =
  (
    context: NoticeContext,
    handoff: Option.Option<string>,
    path: string,
    opId: OpId,
  ) =>
  () =>
    Option.match(handoff, {
      onNone: () => Effect.succeed(Option.none<string>()),
      onSome: (text) =>
        keptIncompleteFindings(
          context.capabilities.stateFiles,
          { path, opId },
          text,
        ),
    })

/**
 * When there is a reason: runs `kept`, the stopgap's write, then adds
 * `lineFor(reason, file)` to {@link AfterResult}; nothing otherwise, so
 * no file is written for a review the marker did not stop.
 */
const noticeAfterResult = <E>(
  reason: Option.Option<string>,
  kept: () => Effect.Effect<Option.Option<string>, E>,
  lineFor: (reason: string, file: Option.Option<string>) => string,
) =>
  Effect.flatMap(AfterResult, (after) =>
    Option.match(reason, {
      onNone: () => Effect.void,
      onSome: (given) =>
        Effect.flatMap(kept(), (file) => after.add(lineFor(given, file))),
    }),
  )
