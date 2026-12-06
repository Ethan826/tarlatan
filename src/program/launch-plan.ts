// What a launch plan is: the facts, steps and events that differ by role,
// which the launch protocol (attempt.ts) and each role's plan share.
import { Effect, Option } from "effect"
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
import type { SessionLine } from "../features/session-line-model.ts"
import type { DecodedAttempt } from "../features/step-outcome.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { AttemptFiles } from "./attempt-files.ts"

/**
 * The facts a handoff command observes before the rules, without staging
 * anything: the owner's `--attest`, whether the recorded reports are
 * intact, and the snapshot, awaited until step 2 takes it (dogfood-22
 * owner ruling 6).
 */
export interface HandoffFacts {
  readonly attested: boolean
  readonly reportsIntact: boolean
  readonly snapshot: SnapshotReading
}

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
}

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
   * The handoff facts before the rules; runs after the settle step and stages
   * nothing.
   */
  readonly observe: (fold: SessionFold) => Effect.Effect<HandoffFacts, E>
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
   * The client's argv from the brief and the attempt's files (a fixed profile).
   */
  readonly argv: (
    brief: string,
    files: AttemptFiles,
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
}

/**
 * The post-admission step of a launch that makes nothing then: nothing runs
 * after the settle step either.
 */
export const nothingAdmitted = (): Effect.Effect<AdmittedLaunch> =>
  Effect.succeed({ afterSettled: Effect.void })

/**
 * Batch F's extra events for a role that records none (`implement`, `correct`).
 */
export const noFinishedExtras = (): ReadonlyArray<ProjectEvent> => []

/**
 * The step after the leader's exit for a role that records nothing then
 * (`implement`, `correct`).
 */
export const nothingAfterExit = (): Effect.Effect<
  ReadonlyArray<ProjectEvent>
> => Effect.succeed([])
