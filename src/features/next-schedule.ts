// What `next` shows of the schedule (dogfood-24 owner ruling 14): the
// review its `review` line is scheduled as, the editor of its `implement`
// and `correct` lines (review finding R4 of 2026-12-08), and the gate
// client while the schedule owes the gate. The schedule and the verdict
// stay separate: the verdict is the rules', judged by the scheduled
// client's pin and hold.
import { Option, Schema } from "effect"
import type { Client } from "../domain/clients.ts"
import type { ScheduledReview } from "../domain/next.ts"
import { type NextReview, ReviewDue } from "../domain/next-review.ts"
import {
  Correct,
  Implement,
  Review,
  type SessionCommand,
} from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import { editingChoiceOf } from "./command-rules-gate.ts"
import { scheduledReviewOf } from "./review-schedule.ts"
import { openSessionOf } from "./session-phases.ts"

/**
 * The review the schedule names for `command`'s line: for `review`, the
 * scheduled review (review-schedule.ts), which with `NoReviewOwed` is the
 * gate client on the whole tree while the optional re-review after an
 * overrule may run, and none otherwise; none for every other command.
 */
export const scheduledFor = (
  command: SessionCommand,
  state: SessionState,
): Option.Option<ScheduledReview> =>
  Schema.is(Review)(command) ? scheduledReviewOf(state) : Option.none()

/**
 * The editor `next` labels `command`'s line with (Codex editing design,
 * "Lifting the refusal"; review finding R4 of 2026-12-08): for
 * `implement` and `correct` in an open session, the session's recorded
 * implementer or corrector, which the line's verdict judges; none for
 * every other command and with no session open, as the review line shows
 * no schedule then.
 */
export const editorFor = (
  command: SessionCommand,
  state: SessionState,
): Option.Option<Client> =>
  Schema.is(Implement)(command) || Schema.is(Correct)(command)
    ? Option.map(
        openSessionOf(state),
        () => editingChoiceOf(command, state).chosen,
      )
    : Option.none()

/**
 * The gate client while the schedule owes the gate review in `state`
 * (dogfood-23 owner ruling 12): the open session's `nextReview` when it is
 * a `ReviewDue` with `gateOwed`, so `next` shows the gate line even while
 * the `review` line is refused, as for an unusable gate attempt awaiting
 * `back-up`; none otherwise.
 */
export const gateOwedBy = (state: SessionState): Option.Option<Client> =>
  Option.flatMap(openSessionOf(state), (session) =>
    Option.map(
      Option.filter(Option.some(session.nextReview), isGateOwed),
      (due) => due.client,
    ),
  )

/** Whether the schedule owes the gate review. */
const isGateOwed = (next: NextReview): next is ReviewDue =>
  Schema.is(ReviewDue)(next) && next.gateOwed
