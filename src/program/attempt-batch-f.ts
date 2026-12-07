// Batch F: the events that close an attempt, built from what the run
// published; pure, so it stands apart from the steps that run the client.
import { Option } from "effect"
import type { PathsDeleted } from "../domain/editing-events.ts"
import { Finished } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import { ReportRecorded } from "../domain/session-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import type { Sha256 } from "../domain/session.ts"
import type { StepCostRecorded } from "../domain/step-cost.ts"
import type { DecodedAttempt } from "../features/step-outcome.ts"
import type { LaunchPlan } from "./launch-plan.ts"
import type { AttemptFiles } from "./attempt-files.ts"

/** The digests of the published raw and handoff files. */
export interface Digests {
  readonly rawSha256: Sha256
  readonly handoffSha256: Sha256
}

/** What batch F reads of the attempt: its session, op, files and digests. */
export interface Attempt {
  readonly session: OpenSession
  readonly opId: OpId
  readonly files: AttemptFiles
  readonly digests: Digests
}

/**
 * What batch F adds to the files: the outcome, its decoding, the cost read
 * from the published raw file, and the tail.
 */
export interface Closed {
  readonly outcome: StepOutcome
  readonly decoded: DecodedAttempt
  readonly endedAt: number
  readonly cost: StepCostRecorded
  /** The attempt's deletions, when the check found any (D3). */
  readonly deleted: Option.Option<PathsDeleted>
  readonly tail: ReadonlyArray<ProjectEvent>
}

/**
 * Batch F: `Finished` with its `ReportRecorded`, the step's
 * `StepCostRecorded` (dogfood-20 owner ruling 4), an editing attempt's
 * `PathsDeleted` (Codex editing, D3), the plan's extras, then
 * the events of the step after the exit and the end tree's `SnapshotKept`.
 */
export const batchF = <E>(
  plan: LaunchPlan<E>,
  attempt: Attempt,
  closed: Closed,
) => {
  const { opId, session } = attempt
  const finished = new Finished({
    opId,
    outcome: closed.outcome,
    endedAt: closed.endedAt,
  })
  const extras = plan.finishedExtras({
    session,
    opId,
    outcome: closed.outcome,
    decoded: closed.decoded,
  })
  return [
    finished,
    reportOf(plan, attempt),
    closed.cost,
    ...Option.toArray(closed.deleted),
    ...extras,
    ...closed.tail,
  ]
}

/** The attempt's `ReportRecorded`: its role, files and their digests. */
const reportOf = <E>(plan: LaunchPlan<E>, attempt: Attempt) =>
  new ReportRecorded({
    sessionId: attempt.session.opened.sessionId,
    opId: attempt.opId,
    role: plan.role,
    rawPath: attempt.files.raw,
    rawSha256: attempt.digests.rawSha256,
    handoffPath: attempt.files.handoff,
    handoffSha256: attempt.digests.handoffSha256,
  })
