// What a launch plan is: the facts, steps and events that differ by role,
// which the launch protocol (attempt.ts) and each role's plan share.
import { Array as Arr, Effect, Option } from "effect"
import type { Client } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import type { StdoutLine } from "../domain/process.ts"
import type { Role } from "../domain/roles.ts"
import type { Correct, Implement, Review } from "../domain/session.ts"
import type {
  OpenSession,
  SessionFold,
  SessionState,
} from "../domain/session-state.ts"
import {
  type SnapshotCheck,
  SnapshotAwaited,
  type SnapshotReading,
} from "../features/command-checks.ts"
import type { DecodedAttempt } from "../features/step-outcome.ts"
import type { StoppedReviewFact } from "../features/stopped-review-fact.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { AttemptFiles } from "./attempt-files.ts"
import type { PrepareInput, Prepared } from "./launch-prepared.ts"
import type { StoppedReading } from "./stopped-review-observed.ts"

/** What a launch that reads no stopped review reads before its log phase. */
export { nothingRead } from "./stopped-review-observed.ts"

/**
 * The facts a handoff command observes before the rules, without staging
 * anything: the owner's `--attest`, whether the recorded reports are
 * intact, and the snapshot, awaited until step 2 takes it (dogfood-22
 * owner ruling 6); and, for `correct` after an unusable review, what that
 * review's handoff shows (dogfood-34 ruling 2), none for every other launch.
 */
export interface HandoffFacts {
  readonly attested: boolean
  readonly reportsIntact: boolean
  readonly snapshot: SnapshotReading
  readonly stoppedReview: Option.Option<StoppedReviewFact>
}

/** What a plan prepares; see launch-prepared.ts. */
export type {
  AdmittedLaunch,
  IntentEvents,
  PrepareInput,
  Prepared,
} from "./launch-prepared.ts"
export { nothingAdmitted, noIntentEvents } from "./launch-prepared.ts"

/**
 * Who launches what: the rules' command, the role, the client, `--waive`
 * and `--attest`, which the log phase judges with before any observation
 * (dogfood-22 owner ruling 6; false for `implement`, which takes none).
 */
interface LaunchIdentity {
  readonly command: Implement | Review | Correct
  readonly role: Role
  readonly provider: Client
  readonly attest: boolean
  readonly waive: boolean
}

/** The steps a plan runs before admission. */
interface LaunchBefore<E> {
  /**
   * The one read made before the log phase: `correct`'s read of an awaited
   * unusable review's handoff (stopped-review-observed.ts; F1 and F3 of
   * review mxgu14uj-is0agc), whose fact the log phase judges too and which
   * `observe` takes; `nothingRead` for the other launches. Never
   * fails: a failed read is kept for `observe`.
   */
  readonly readBefore: (state: SessionState) => Effect.Effect<StoppedReading>
  /**
   * The handoff facts before the rules, from the fold, the log `events` it
   * folds and what `readBefore` read; runs after the
   * settle step and stages nothing. A recorded file the launch reads that
   * is missing or changed fails it here, before the snapshot (dogfood-23
   * owner ruling 18).
   */
  readonly observe: (
    fold: SessionFold,
    events: ReadonlyArray<ProjectEvent>,
    stopped: StoppedReading,
  ) => Effect.Effect<HandoffFacts, E>
  /**
   * Step 2, once every prerequisite passed: the snapshot taken, which the
   * rules judge again and the start keeps (dogfood-22 owner ruling 8).
   */
  readonly snapshot: (session: OpenSession) => Effect.Effect<SnapshotCheck, E>
  /** The brief, round and consent events, from recorded files only. */
  readonly prepare: (input: PrepareInput) => Effect.Effect<Prepared<E>, E>
}

/** What a plan says about the client's run and its output. */
interface LaunchClientRun {
  /**
   * The client's argv from the brief, the attempt's files, the open
   * session, whose worktree a Codex editor names (a fixed profile), and
   * the post-admission step's `permissions`, which a Codex review's argv
   * takes (dogfood-33 ruling 1).
   */
  readonly argv: (
    brief: string,
    files: AttemptFiles,
    session: OpenSession,
    permissions: ReadonlyArray<string>,
  ) => readonly [string, ...Array<string>]
  /**
   * The client's whole environment from tarlatan's own: `clientEnvironment`
   * for the editing roles (decision P2), and the reviewer's own for a
   * review (dogfood-9 owner ruling 3).
   */
  readonly environment: (
    parent: Readonly<Record<string, string>>,
  ) => Readonly<Record<string, string>>
}

/** How a plan reads the client's handoff and its decoded output. */
interface LaunchHandoff<E> {
  /**
   * The handoff bytes once the leader exited, from its files or its output
   * lines; empty when the client gave none.
   */
  readonly handoff: (
    files: AttemptFiles,
    lines: ReadonlyArray<StdoutLine>,
  ) => Effect.Effect<Uint8Array, E | StateFileFailed>
  /**
   * The decoded output classification reads, from the lines and the
   * handoff's text; none when the handoff's bytes are not UTF-8 (review
   * finding R04).
   */
  readonly decode: (
    lines: ReadonlyArray<StdoutLine>,
    handoff: Option.Option<string>,
  ) => DecodedAttempt
}

/** The steps a plan runs once the leader has exited, up to batch F. */
interface LaunchAfter<E> {
  /**
   * Publishes what follows from attempt `opId`'s handoff text, before
   * batch F (a review's findings draft, which names the review's op); not
   * run when the handoff is not UTF-8.
   */
  readonly afterHandoff: (
    session: OpenSession,
    opId: OpId,
    handoff: string,
  ) => Effect.Effect<void, E | StateFileFailed>
  /**
   * The events batch F appends after `Finished` and `ReportRecorded`, from
   * the attempt's classified outcome and what was decoded: a usable
   * review's `FindingsRecorded`; none for other roles. Pure.
   */
  readonly finishedExtras: (input: FinishedInput) => ReadonlyArray<ProjectEvent>
  /**
   * Runs once the leader exited and its files are published, before
   * batch F, whatever the handoff's encoding (dogfood-9 owner ruling 8),
   * and returns the events batch F appends after `finishedExtras`: a
   * review's rollout event; none for other roles. It never fails: what it
   * could not do is an event, and the attempt's outcome does not depend
   * on it.
   */
  readonly afterExit: (
    input: ExitInput,
  ) => Effect.Effect<ReadonlyArray<ProjectEvent>>
}

/**
 * One launch command: the rules' command, the role and client it
 * launches, the owner's `--waive`, and the steps that differ by role.
 * Errors of type `E` stop the command like any other failure.
 */
export interface LaunchPlan<E>
  extends
    LaunchIdentity,
    LaunchBefore<E>,
    LaunchClientRun,
    LaunchHandoff<E>,
    LaunchAfter<E> {}

/**
 * What {@link program/launch-plan!LaunchPlan.afterExit} runs from: the
 * session, the attempt, its files and the leader's output lines.
 */
export interface ExitInput {
  readonly session: OpenSession
  readonly opId: OpId
  readonly files: AttemptFiles
  readonly lines: ReadonlyArray<StdoutLine>
}

/**
 * What {@link program/launch-plan!LaunchPlan.finishedExtras} decides from: the
 * session, the attempt, its outcome and its decoded output.
 */
export interface FinishedInput {
  readonly session: OpenSession
  readonly opId: OpId
  readonly outcome: StepOutcome
  readonly decoded: DecodedAttempt
}

/** The facts of a command with no handoff: `implement`. */
export const noHandoffFacts: HandoffFacts = {
  attested: false,
  reportsIntact: true,
  snapshot: new SnapshotAwaited(),
  stoppedReview: Option.none(),
}

/**
 * Batch F's extra events for a role that records none (`implement`, `correct`).
 */
export const noFinishedExtras = (): ReadonlyArray<ProjectEvent> => Arr.empty()

/**
 * The step after the leader's exit for a role that records nothing then
 * (`implement`, `correct`).
 */
export const nothingAfterExit = (): Effect.Effect<
  ReadonlyArray<ProjectEvent>
> => Effect.succeed(Arr.empty())
