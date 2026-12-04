// The reads status makes of the log: the awaited review, the task review
// check, the open line, an unrun worktree check and the kept refs.
import { Array as Arr, Effect, Formatter, Option, Result, Schema } from "effect"
import { TaskReviewChecked } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { type AwaitedReview } from "../domain/next.ts"
import { type OpenSession, SessionState } from "../domain/session-state.ts"
import { keptRefsBySession } from "../features/kept-refs.ts"
import { keptSnapshotsIn } from "../features/kept-trees.ts"
import { awaitedReview, awaitedReviewOf } from "../features/next.ts"
import { type SessionLine } from "../features/session-line-model.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { recordedWorktree, type WorktreeReading } from "./worktree-reading.ts"
import { UnreadAtHead, type WorktreeCheckUnrun } from "./session-git.ts"
import type { StatusContext } from "./status-context.ts"
import {
  KeptRefsIncomplete,
  KeptRefsListed,
  KeptRefsSkipped,
  type KeptRefsStatus,
} from "./status-entries.ts"

/** Why the ref listing is skipped with no worktree recorded. */
const noWorktreeReason = "no supervisor worktree is recorded"

/**
 * The awaited review in `state`, the session line being `line`
 * (dogfood-14 owner rulings 4 and 7): the review `awaitedReviewOf` names,
 * with each finding as `awaitedReview` shows it; none with no session open
 * or no review awaited. Status shows its findings as `awaitedFindings` and
 * `next` shows the whole review, both from this one fold of the line
 * (review 4 F3).
 */
export const awaitedReviewIn = (
  state: SessionState,
  line: Option.Option<SessionLine>,
): Option.Option<AwaitedReview> =>
  Option.map(
    Option.product(openSessionOf(state), awaitedReviewOf(state, line)),
    ([session, reviewOpId]) => awaitedReview(session, reviewOpId),
  )

/**
 * The `TaskReviewChecked` that `session` recorded at its open, if it recorded
 * one.
 */
export const checkOf = (
  events: ReadonlyArray<ProjectEvent>,
  session: OpenSession,
): Option.Option<TaskReviewChecked> =>
  Arr.findFirst(
    Arr.filter(events, Schema.is(TaskReviewChecked)),
    (check) => check.sessionId === session.opened.sessionId,
  )

/**
 * The open session with its line, folded once from `events` for both the
 * line report and the rate-limited attempt (dogfood-13); none when no
 * session is open or the log holds no line for it.
 */
export const openSessionLine = (
  state: SessionState,
  sessionLine: Option.Option<SessionLine>,
): Option.Option<{
  readonly session: OpenSession
  readonly line: SessionLine
}> => {
  const withLine = (session: OpenSession) =>
    Option.map(sessionLine, (line) => ({ session, line }))
  return Option.flatMap(openSessionOf(state), withLine)
}

/**
 * A worktree check that could not run, as status reports it: not passed,
 * with the failure as the detail (review item R01). Status still answers.
 * An attribute source left unread after a HEAD read keeps that HEAD, so a
 * moved HEAD is still a finding (owner finding F3, dogfood-3a round 2).
 */
export const unrunCheck = (failure: WorktreeCheckUnrun | UnreadAtHead) =>
  Effect.succeed<WorktreeReading>(
    Schema.is(UnreadAtHead)(failure)
      ? {
          verdict: Result.fail(Formatter.formatJson(failure.unread)),
          head: Option.some(failure.head),
        }
      : {
          verdict: Result.fail(Formatter.formatJson(failure)),
          head: Option.none(),
        },
  )

/**
 * The kept refs listed in the recorded worktree's repository, grouped and
 * marked by Features; shown with the reason when the listing may be
 * incomplete (review 3 F3); skipped with the reason when no worktree is
 * recorded or the listing fails. Never fails, never writes.
 */
export const keptRefsOf = (
  context: StatusContext,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Option.match(recordedWorktree(events), {
    onNone: () =>
      Effect.succeed<KeptRefsStatus>(
        new KeptRefsSkipped({ reason: noWorktreeReason }),
      ),
    onSome: (recorded) =>
      Effect.match(context.capabilities.listKeptRefs(recorded), {
        onFailure: (unlisted): KeptRefsStatus =>
          new KeptRefsSkipped({ reason: unlisted.reason }),
        onSuccess: (listing): KeptRefsStatus => {
          const sessions = keptRefsBySession(
            listing.entries,
            keptSnapshotsIn(events),
          )
          return Option.match(listing.incomplete, {
            onNone: () => new KeptRefsListed({ sessions }),
            onSome: (reason) => new KeptRefsIncomplete({ sessions, reason }),
          })
        },
      }),
  })
