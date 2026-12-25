// What a launch plan prepares, once the rules allow the launch and before
// admission: the input it prepares from, the brief, the round, batch I's
// events and the post-admission step. Apart from launch-plan.ts, which
// re-exports it, so each module stays short.
import { Array as Arr, Effect, Option, type Scope } from "effect"
import type { OpId } from "../domain/ids.ts"
import type { ClientWatch } from "./client-watch.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import type { SnapshotCheck } from "../features/command-checks.ts"
import type { SessionLine } from "../features/session-line-model.ts"
import type { StoppedReviewFact } from "../features/stopped-review-fact.ts"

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
  /**
   * What the rules judged of a stopped review's handoff (dogfood-34
   * ruling 2): the fact the plan observed, none for every other launch.
   * The correction brief takes the reviewer's reason from it (ruling 8).
   */
  readonly stoppedReview: Option.Option<StoppedReviewFact>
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
   * and before the brief is published (dogfood-11 ruling 3): the
   * temporary directory of a launch with test commands, a Codex editor's
   * or a Codex review's, then the launch files and the profile. Every
   * check that can refuse before admission ran in `prepare`. The
   * directory's release is a finalizer of the launch's scope, which reads
   * `watch` to remove the directory only once the client never started or
   * has exited (dogfood-33 ruling 2; launch-scratch.ts).
   * {@link nothingAdmitted} for a launch that makes nothing.
   */
  readonly admitted: (
    opId: OpId,
    watch: ClientWatch,
  ) => Effect.Effect<AdmittedLaunch, E, Scope.Scope>
}

/** What the post-admission step gives the client's launch. */
export interface AdmittedLaunch {
  /**
   * The variables the launch adds to the client's environment: a Codex
   * editor's `TMPDIR`, `TMP` and `TEMP`, its launch's temporary directory
   * (Codex editing design, D6), with `TMPPREFIX` in it (dogfood-52), and a
   * Codex review's temporary and cache
   * variables (dogfood-33 ruling 3); none for any other launch.
   */
  readonly environment: Readonly<Record<string, string>>
  /**
   * A Codex review's permission profile arguments for its argv
   * (dogfood-33 ruling 1); none for any other launch.
   */
  readonly permissions: ReadonlyArray<string>
}

/** The post-admission step of a launch that makes nothing then. */
export const nothingAdmitted = (): Effect.Effect<AdmittedLaunch> =>
  Effect.succeed({ environment: {}, permissions: Arr.empty() })

/**
 * Batch I's events around the intent of a launch that records none there
 * (`implement`, `correct`).
 */
export const noIntentEvents = (): IntentEvents => ({
  first: Arr.empty(),
  afterIntent: Arr.empty(),
})
