// What a launch plan prepares, once the rules allow the launch and before
// admission: the input it prepares from, the brief, the round, batch I's
// events and the post-admission step. Apart from launch-plan.ts, which
// re-exports it, so each module stays short.
import { Effect, Option } from "effect"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import type { SnapshotCheck } from "../features/command-checks.ts"
import type { SessionLine } from "../features/session-line-model.ts"

/**
 * What a plan prepares from: the open session, its state, its line and the
 * snapshot taken, if any.
 */
export interface PrepareInput {
  readonly session: OpenSession
  readonly state: SessionState
  /** The open session's line (session-line.ts), which the last edit follows. */
  readonly line: SessionLine
  readonly snapshot: Option.Option<SnapshotCheck>
  /** The log as the launch read it, which the fold folded. */
  readonly events: ReadonlyArray<ProjectEvent>
}

/**
 * The events batch I holds around attempt `opId`'s `Intended`, besides the
 * consent events: `first`, before everything (a departure's `ClientChosen`),
 * and `afterIntent`, right after `Intended` (a review's `ReviewScoped`;
 * dogfood-23 owner rulings 5 and 17).
 */
export interface IntentEvents {
  readonly first: ReadonlyArray<ProjectEvent>
  readonly afterIntent: ReadonlyArray<ProjectEvent>
}

/**
 * What a plan prepares once the rules allow it, before admission; `E` is
 * the plan's failure, which its post-admission step may also fail with.
 */
export interface Prepared<E> {
  /** The prompt the client receives. */
  readonly brief: string
  /** The correction round (decision P9); 0 for the implementation. */
  readonly round: number
  /** The events written in batch I before `Intended` (the owner's consent). */
  readonly consent: ReadonlyArray<ProjectEvent>
  /** Batch I's events around the intent of the attempt `opId` admitted. */
  readonly intentEvents: (opId: OpId) => IntentEvents
  /**
   * What must follow admission, run once the grant's op id `opId` exists
   * and before the brief is published (dogfood-11 ruling 3): with test
   * commands, the temporary directory, the launch files and the profile.
   * Every check that can refuse ran in `prepare`. It returns the step that
   * runs once the attempt has settled, after batch F and step 8: the
   * temporary directory's removal. It never runs on a failure or an
   * interruption. {@link nothingAdmitted} for a launch without test
   * commands and for a review.
   */
  readonly admitted: (opId: OpId) => Effect.Effect<AdmittedLaunch, E>
}

/** What the post-admission step leaves for after the step has settled. */
export interface AdmittedLaunch {
  /**
   * Runs after step 8; never fails, and its warnings go to the owner, not the
   * log.
   */
  readonly afterSettled: Effect.Effect<void>
  /**
   * The variables the launch adds to the client's environment: a Codex
   * editor's `TMPDIR`, `TMP` and `TEMP`, its launch's temporary directory
   * (Codex editing design, D6); none for any other launch.
   */
  readonly environment: Readonly<Record<string, string>>
}

/**
 * The post-admission step of a launch that makes nothing then: nothing runs
 * after the settle step either.
 */
export const nothingAdmitted = (): Effect.Effect<AdmittedLaunch> =>
  Effect.succeed({ afterSettled: Effect.void, environment: {} })

/**
 * Batch I's events around the intent of a launch that records none there
 * (`implement`, `correct`).
 */
export const noIntentEvents = (): IntentEvents => ({
  first: [],
  afterIntent: [],
})
