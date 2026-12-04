// The events of task rulings and of `session open`'s task-review check
// (dogfood-18; design "The commands", "The log"). `TaskRulingAdded` records
// an owner ruling on a task file, by its path, before any session;
// `TaskReviewChecked` records what `session open` found about the task's
// review and rulings when it opened a session. Both need log format 3, so
// v0.2.x refuses a log that holds one as newer rather than dropping it.
// Re-exported by events.ts, which holds the union.
import { Schema } from "effect"
import { OpId, Revision, TaskRulingId } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { SessionId, Sha256 } from "./session.ts"

const pathText = Schema.String.check(Schema.isNonEmpty())
const nonEmptyText = Schema.String.check(Schema.isNonEmpty())

/**
 * The owner's task ruling `rulingId` on the task file at `taskPath`
 * (dogfood-18 owner rulings 1 and 2): the path absolute with every link
 * resolved, in the spelling it was recorded with; `taskSha256`, the
 * digest the file had when the ruling was made; `text`, non-empty and
 * kept exactly as given; the earlier ruling of the same path it
 * `supersedes`, if any; and `settles`, the qualified ids
 * `<reviewOpId>:<findingId>` of the task reviews' findings it settles,
 * each once, in the order first given. A ruling is in force until a later
 * ruling of the same path supersedes it. Appended by `task ruling add`,
 * outside any session. Needs log format 3.
 */
export class TaskRulingAdded extends Schema.TaggedClass<TaskRulingAdded>()(
  "TaskRulingAdded",
  {
    rulingId: TaskRulingId,
    taskPath: pathText,
    taskSha256: Sha256,
    text: nonEmptyText,
    supersedes: Schema.OptionFromOptionalKey(TaskRulingId),
    settles: Schema.Array(nonEmptyText),
  },
) {}

/**
 * The task review `session open` used (dogfood-18 owner ruling 4): its
 * operation, the HEAD its intent recorded (`headRevision`) and its
 * outcome, `Success` or `ChangesRequested` with decoded findings.
 */
export const CheckedReview = Schema.Struct({
  opId: OpId,
  headRevision: Revision,
  outcome: StepOutcome,
})
/** The task review a check used; see {@link CheckedReview}. */
export type CheckedReview = typeof CheckedReview.Type

/**
 * What `session open` found for session `sessionId`'s task (dogfood-18
 * owner ruling 4; design "The commands"): the task path, resolved, and
 * the digest of the bytes it read; `review`, the latest usable task review
 * of the path at that digest, or none; `headNow`, the HEAD the session
 * opens on, which may differ from the review's (Pinnule item 19: a HEAD
 * change does not make a review stale, the owner judges); whether
 * `taskReview.required` was set; and `unsettled`, the qualified ids of
 * the review's findings that no task ruling in force settles. Appended in
 * the open batch only when the path has a task review or a task ruling,
 * or a review is required, so other opens stay at their format. Needs log
 * format 3.
 */
export class TaskReviewChecked extends Schema.TaggedClass<TaskReviewChecked>()(
  "TaskReviewChecked",
  {
    sessionId: SessionId,
    taskPath: pathText,
    taskSha256: Sha256,
    review: Schema.OptionFromOptionalKey(CheckedReview),
    headNow: Revision,
    required: Schema.Boolean,
    unsettled: Schema.Array(nonEmptyText),
  },
) {}
