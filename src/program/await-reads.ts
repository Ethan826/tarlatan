// What `tl await` reads and prints (dogfood-21 owner rulings 6 to 8): the
// two reads it takes afresh each time, the result it prints, rebuilt from
// one read of the log, and the decoded UTC listing. Apart from the loop
// (await-loop.ts) so that selection (await.ts) and the loop share them.
import { Effect, Match, Option, Schema } from "effect"
import { AwaitEndedByOwner } from "../domain/await.ts"
import type {
  AwaitedOperation,
  StepEndRead,
} from "../domain/await-operation.ts"
import { TaskReviewRecorded } from "../domain/events.ts"
import { CheckEndRead } from "../domain/check-read-outcome.ts"
import type { TimedProcess } from "../domain/launcher.ts"
import type {
  ProcessListingUndecodable,
  ProcessReadFailed,
} from "../domain/process.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { endOf } from "../features/await-end.ts"
import { opIdOf } from "../features/await-operation.ts"
import { decodeUtcPs } from "../format/utc-start.ts"
import { AttemptRecorded } from "./attempt.ts"

/**
 * What `await` reads, each call afresh: the log's events, every
 * transaction committed before the read began included, and the UTC
 * process listing as raw text.
 */
export interface AwaitReads<E> {
  readonly readEvents: Effect.Effect<ReadonlyArray<ProjectEvent>, E>
  readonly readListing: Effect.Effect<string, ProcessReadFailed>
}

/**
 * What `await` prints: the step's result as the launch prints it, the
 * task review's record as `task review` prints it (dogfood-21 owner
 * ruling 8), or a check's end in `CheckEnded`'s shape with its read
 * outcome, `NotRun(Interrupted)` for one that reads as interrupted
 * (dogfood-26 ruling 6) and `NotRun(TimedOut)` for one whose command timed
 * out (dogfood-35 ruling 4). Encoding a member through this union gives
 * what encoding it through its own class gives.
 */
export const AwaitedResult = Schema.Union([
  AttemptRecorded,
  TaskReviewRecorded,
  CheckEndRead,
])
/** What `await` prints; see {@link AwaitedResult}. */
export type AwaitedResult = typeof AwaitedResult.Type

/**
 * What `events` say of `operation`'s end, as a result: some result for an
 * end record, none for no end, and `AwaitEndedByOwner` for the owner's end
 * (ruling 7, in that order).
 */
export const endedIn = (
  events: ReadonlyArray<ProjectEvent>,
  operation: AwaitedOperation,
): Effect.Effect<Option.Option<AwaitedResult>, AwaitEndedByOwner> =>
  Match.valueTags(endOf(events, operation), {
    StepEndRead: (end) => Effect.succeedSome(attemptRecordedOf(end)),
    TaskReviewEndRead: (end) => Effect.succeedSome(end.recorded),
    OwnerEndRead: () =>
      Effect.fail(new AwaitEndedByOwner({ opId: opIdOf(operation) })),
    NoEndRead: () => Effect.succeedNone,
  })

/**
 * A UTC listing, read and decoded, or the failure of either; both carry
 * the reason.
 */
export const listedProcesses = <E>(
  reads: AwaitReads<E>,
): Effect.Effect<
  ReadonlyArray<TimedProcess>,
  ProcessReadFailed | ProcessListingUndecodable
> =>
  Effect.flatMap(reads.readListing, (text) =>
    Effect.fromResult(decodeUtcPs(text)),
  )

/**
 * The step's result as the launch prints it, rebuilt from its end (ruling
 * 8): the op and grant of its `Intended`, the outcome of its `Finished`,
 * the files its `ReportRecorded` names and the cost recorded for it.
 */
const attemptRecordedOf = (end: StepEndRead) =>
  new AttemptRecorded({
    opId: end.intended.opId,
    grantId: end.intended.grantId,
    outcome: end.finished.outcome,
    rawPath: end.report.rawPath,
    handoffPath: end.report.handoffPath,
    cost: end.cost,
  })
