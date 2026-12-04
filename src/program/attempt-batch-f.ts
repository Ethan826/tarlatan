// Batch F: the events that close an attempt, built from what the run
// published; pure, so it stands apart from the steps that run the client.
import type { Option } from "effect"
import { Finished, type LogPosition } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import type { ClientExit, StdoutLine } from "../domain/process.ts"
import { ReportRecorded } from "../domain/session-events.ts"
import type { Sha256 } from "../domain/session.ts"
import type { DecodedAttempt } from "../features/step-outcome.ts"
import type { LaunchPlan } from "./launch-plan.ts"
import type { AttemptFiles } from "./attempt-files.ts"
import type { LaunchState } from "./attempt-run.ts"

/** What publishing the raw and handoff files leaves for batch F. */
export interface Published {
  readonly rawSha256: Sha256
  readonly handoffSha256: Sha256
  readonly handoffText: Option.Option<string>
}

/** What closing the attempt needs from the earlier steps. */
export interface Closing {
  readonly files: AttemptFiles
  readonly lines: ReadonlyArray<StdoutLine>
  readonly exit: ClientExit
  readonly position: LogPosition
  readonly published: Published
}

/** What batch F adds to the files: the outcome, its decoding and tail. */
export interface Closed {
  readonly outcome: StepOutcome
  readonly decoded: DecodedAttempt
  readonly endedAt: number
  readonly tail: ReadonlyArray<ProjectEvent>
}

/**
 * Batch F: `Finished` with its `ReportRecorded`, the plan's extras, then
 * the events of the step after the exit and the end tree's `SnapshotKept`.
 */
export const batchF = <E>(
  plan: LaunchPlan<E>,
  state: LaunchState,
  closing: Closing,
  closed: Closed,
) => {
  const { opId } = state.intent
  const finished = new Finished({
    opId,
    outcome: closed.outcome,
    endedAt: closed.endedAt,
  })
  const report = new ReportRecorded({
    sessionId: state.session.opened.sessionId,
    opId,
    role: plan.role,
    rawPath: closing.files.raw,
    rawSha256: closing.published.rawSha256,
    handoffPath: closing.files.handoff,
    handoffSha256: closing.published.handoffSha256,
  })
  const extras = plan.finishedExtras({
    session: state.session,
    opId,
    outcome: closed.outcome,
    decoded: closed.decoded,
  })
  return [finished, report, ...extras, ...closed.tail]
}
