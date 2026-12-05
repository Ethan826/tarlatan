// The operation `tl await` waits on and what one read of the log says of
// its end (dogfood-21 owner rulings 7 and 8): a step attempt or a task
// review, named by its intent; and its end record, the owner's end, or
// nothing yet.
import { Schema } from "effect"
import { ReportRecorded } from "./session-events.ts"
import { Finished, Intended } from "./step-events.ts"
import { ShownCost } from "./step-cost-totals.ts"
import { TaskReviewIntended, TaskReviewRecorded } from "./task-review-events.ts"

/** A step attempt, named by its `Intended`. */
export class AwaitedStep extends Schema.TaggedClass<AwaitedStep>()(
  "AwaitedStep",
  { intended: Intended },
) {}

const awaitedTaskReviewClass = Schema.TaggedClass<AwaitedTaskReview>()
/** A task review, named by its `TaskReviewIntended`. */
export class AwaitedTaskReview extends awaitedTaskReviewClass(
  "AwaitedTaskReview",
  { intended: TaskReviewIntended },
) {}

/** An operation `await` can wait on. */
export const AwaitedOperation = Schema.Union([AwaitedStep, AwaitedTaskReview])
/** An awaited operation; see {@link AwaitedOperation}. */
export type AwaitedOperation = typeof AwaitedOperation.Type

/**
 * A step's end record: its `Finished`, the `ReportRecorded` of the same op
 * id, and the cost its `StepCostRecorded` reports, or `CostUnrecorded` for
 * an end recorded before dogfood-20.
 */
export class StepEndRead extends Schema.TaggedClass<StepEndRead>()(
  "StepEndRead",
  {
    intended: Intended,
    finished: Finished,
    report: ReportRecorded,
    cost: ShownCost,
  },
) {}

const taskReviewEndReadClass = Schema.TaggedClass<TaskReviewEndRead>()
/** A task review's end record: its `TaskReviewRecorded`. */
export class TaskReviewEndRead extends taskReviewEndReadClass(
  "TaskReviewEndRead",
  { recorded: TaskReviewRecorded },
) {}

/** The owner recorded the step's end with `step-ended`. */
export class OwnerEndRead extends Schema.TaggedClass<OwnerEndRead>()(
  "OwnerEndRead",
  {},
) {}

/** The log holds neither an end record nor the owner's end. */
export class NoEndRead extends Schema.TaggedClass<NoEndRead>()(
  "NoEndRead",
  {},
) {}

/** What one read of the log says of an operation's end. */
export const EndReading = Schema.Union([
  StepEndRead,
  TaskReviewEndRead,
  OwnerEndRead,
  NoEndRead,
])
/** An end reading; see {@link EndReading}. */
export type EndReading = typeof EndReading.Type
