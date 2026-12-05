// What one read of the log says of an awaited operation's end (dogfood-21
// owner rulings 7 and 8): its end record, the owner's end, or nothing yet.
// A step's end record is its `Finished` with the `ReportRecorded` of the
// same op id, so a `Finished` alone, or another op's report, never ends
// it; a task review's is its `TaskReviewRecorded`.
import { Match, Option } from "effect"
import {
  type AwaitedOperation,
  type EndReading,
  NoEndRead,
  OwnerEndRead,
  StepEndRead,
  TaskReviewEndRead,
} from "../domain/await-operation.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { ReportRecorded, StepEndedByOwner } from "../domain/session-events.ts"
import { Finished, type Intended } from "../domain/step-events.ts"
import { TaskReviewRecorded } from "../domain/task-review-events.ts"
import { firstOf } from "./await-operation.ts"
import { costIndex, shownCost } from "./step-cost-totals.ts"

/** A step's two end records, both of its op id. */
interface StepEndRecords {
  readonly finished: Finished
  readonly report: ReportRecorded
}

/**
 * What `events` say of `operation`'s end, in this order: its end record
 * (for a step, a `Finished` and a `ReportRecorded` of its op id, with the
 * cost of its `StepCostRecorded` or `CostUnrecorded`; for a task review,
 * its `TaskReviewRecorded`); else, for a step, a `StepEndedByOwner` of its
 * op id; else nothing.
 */
export const endOf = (
  events: ReadonlyArray<ProjectEvent>,
  operation: AwaitedOperation,
): EndReading =>
  Match.valueTags(operation, {
    AwaitedStep: (step) => stepEnd(events, step.intended),
    AwaitedTaskReview: (review) => reviewEnd(events, review.intended.opId),
  })

/** A step's end reading (see {@link endOf}). */
const stepEnd = (
  events: ReadonlyArray<ProjectEvent>,
  intended: Intended,
): EndReading =>
  Option.match(stepEndRecords(events, intended.opId), {
    onSome: (records) => stepEndRead(events, intended, records),
    onNone: () => ownerEnd(events, intended.opId),
  })

/** A step's `Finished` and `ReportRecorded`, when both are in the log. */
const stepEndRecords = (events: ReadonlyArray<ProjectEvent>, opId: OpId) =>
  Option.all({
    finished: firstOf(events, Finished, opId),
    report: firstOf(events, ReportRecorded, opId),
  })

/** A step's end record with the cost recorded for it, or none recorded. */
const stepEndRead = (
  events: ReadonlyArray<ProjectEvent>,
  intended: Intended,
  records: StepEndRecords,
): EndReading =>
  new StepEndRead({
    intended,
    finished: records.finished,
    report: records.report,
    cost: shownCost(costIndex(events), intended.opId),
  })

/** The owner's end of a step with no end record, or no end. */
const ownerEnd = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): EndReading =>
  Option.isSome(firstOf(events, StepEndedByOwner, opId))
    ? new OwnerEndRead()
    : new NoEndRead()

/** A task review's end reading (see {@link endOf}). */
const reviewEnd = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): EndReading =>
  Option.match(firstOf(events, TaskReviewRecorded, opId), {
    onSome: (recorded) => new TaskReviewEndRead({ recorded }),
    onNone: () => new NoEndRead(),
  })
