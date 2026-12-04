// The owner's session commands that launch nothing (plan "Commands and
// their prerequisites", "Settlement for owner-ended steps", "Close
// rules"): `session open`, `step-ended` and `session close --abandoned |
// --interrupted | --unconverged`. Each takes the lock, reads the log, asks the command
// rules, and appends one batch. Open needs the worktree check and no
// non-quota hold, and keeps the tree it opens on by ref before its batch
// (dogfood-8); step-ended and close need neither and run no git, so the
// owner's exits stay open when the worktree or a client is broken and
// keep the session's refs. `status` is in status.ts.
import { Array as Arr, Clock, Effect, Option, Record, Result } from "effect"
import {
  Approved,
  SessionClosed,
  SessionOpened,
  StepEndedByOwner,
  WaiverExpired,
} from "../domain/events.ts"
import type { GrantId, OpId, TrancheId } from "../domain/ids.ts"
import { KeptAtOpen } from "../domain/kept-snapshots.ts"
import {
  type CloseKind,
  SessionClose,
  SessionId,
  SessionOpen,
  Sha256,
  StepEnded,
} from "../domain/session.ts"
import type { SessionFold } from "../domain/session-state.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { taskReviewCheck } from "../features/task-review-check.ts"
import { taskReviewCheckLines } from "../format/task-review-check.ts"
import { sha256Of } from "../runtime/state-files.ts"
import { applySettle } from "./admission.ts"
import {
  holdsNow,
  ownerChecks,
  readLog,
  recordedWorktree,
  requireAllowed,
  requireUnheld,
  worktreeReading,
} from "./command-start.ts"
import {
  type SessionCapabilities,
  type SessionContext,
  type SessionSettings,
  WorktreeUnready,
} from "./session-context.ts"
import { taskFileOf } from "./task-review.ts"

/** The owner's options for `session open`. */
export interface OpenOptions {
  readonly tranche: TrancheId
  /** The task file to copy into the state directory and record. */
  readonly taskFile: string
}

/** The owner's options for `session close`. */
export interface CloseOptions {
  /** `abandoned`, `interrupted` or `unconverged`; `finished` is `closeFinished` in handoff.ts. */
  readonly how: CloseKind
  readonly note: string
}

/**
 * What the owner's exits, `step-ended` and `session close --abandoned |
 * --interrupted | --unconverged`, run over: the log, the ledger, the lock and the
 * project, and nothing that runs git (re-review R02; plan "Commands and
 * their prerequisites"). A `SessionContext` is one, so a test may pass
 * either.
 */
export interface ExitContext {
  readonly capabilities: Pick<SessionCapabilities, "log" | "ledger" | "lock">
  readonly settings: Pick<SessionSettings, "project">
}

/**
 * What `step-ended` runs over: the log and the lock, and not the ledger,
 * which it never reads or writes (focused review finding 2). An
 * `ExitContext` or a `SessionContext` is one, so a test may pass either.
 */
export interface StepEndedContext {
  readonly capabilities: Pick<SessionCapabilities, "log" | "lock">
}

/** The owner's attestation for `step-ended`. */
export interface StepEndedOptions {
  readonly opId: OpId
  readonly grantId: GrantId
}

/**
 * `session open`: with no session open, the worktree check passing and
 * no non-quota hold, reads the task file once, as `task ruling add` reads
 * it (resolved, a regular file, no byte cap; `NotARegularFile`
 * otherwise), checks it against its task reviews and rulings
 * (`taskReviewCheck`; dogfood-18 owner ruling 4), publishes a copy of
 * those bytes in the state directory, takes a snapshot of the worktree on
 * its HEAD (the base to be) and keeps it on
 * `refs/tarlatan/<sessionId>/open`, then appends [`SessionOpened`, a
 * `RulingAdded` for each task ruling in force, `TaskReviewChecked` when
 * one is recorded, `SnapshotKept(KeptAtOpen)`, `Approved`] for the
 * tranche at that HEAD in one batch (dogfood-8 owner rulings 3 and 4).
 * With `taskReview.required` and no usable review at the digest it fails
 * with `TaskNotReviewed` before it publishes, keeps or appends anything. A
 * refused snapshot or attribute check, or a failed ref write, fails the
 * command with its typed error before the batch: nothing is appended.
 * After the append, the check's lines go to `warn`, the command's error
 * output. Returns the `SessionOpened`.
 */
export const openSession = (context: SessionContext, options: OpenOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities, settings } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const { state } = foldSession(read.events)
      yield* requireUnheld(new SessionOpen(), state, ownerChecks(true, []))
      const worktree = yield* worktreeReading(context, read.events)
      const holds = yield* holdsNow(context, read)
      yield* requireAllowed(
        new SessionOpen(),
        state,
        ownerChecks(Result.isSuccess(worktree.verdict), holds),
      )
      const head = yield* Effect.mapError(
        Effect.fromResult(worktree.verdict),
        (reason) => new WorktreeUnready({ reason }),
      )
      const recorded = yield* Effect.fromOption(recordedWorktree(read.events))
      const task = yield* taskFileOf(
        capabilities.inspectPath,
        options.taskFile,
        Option.none(),
      )
      const sessionId = SessionId.make(yield* capabilities.newId)
      const checked = yield* Effect.fromResult(
        taskReviewCheck(read.events, {
          sessionId,
          taskPath: task.path,
          taskSha256: Sha256.make(sha256Of(task.bytes)),
          headNow: head,
          required: settings.taskReview.required,
        }),
      )
      const taskPath = `${settings.stateDir}/${sessionId}.task.md`
      const taskSha256 = yield* capabilities.stateFiles.publish(
        taskPath,
        task.bytes,
      )
      const identity = {
        path: recorded.path,
        gitDir: recorded.gitDir,
        commonDir: recorded.commonDir,
      }
      const kept = yield* capabilities
        .keeper(identity)
        .takeAndKeep({ sessionId, point: new KeptAtOpen(), base: head })
      const opened = new SessionOpened({
        sessionId,
        tranche: options.tranche,
        taskPath,
        taskSha256,
        baseRevision: head,
        worktree: identity,
      })
      const approved = new Approved({
        tranche: options.tranche,
        revision: head,
        permits: [],
        base: Option.none(),
      })
      const check = Option.toArray(checked.check)
      yield* capabilities.log.append(read.position, [
        opened,
        ...checked.copies,
        ...check,
        kept,
        approved,
      ])
      yield* Effect.forEach(
        Arr.flatMap(check, taskReviewCheckLines),
        capabilities.warn,
        { discard: true },
      )
      return opened
    }),
  )

/**
 * `step-ended <opId> --grant <grantId>`: the owner attests that the
 * incomplete attempt `opId`, reserved by `grantId`, has ended. Appends
 * `StepEndedByOwner` at the wall clock now; refused for a finished or
 * unknown attempt, another grant, or a second attestation. Only the
 * operation and the grant are taken from `options`, so the facade's
 * tagged command can be passed as it is.
 */
export const stepEnded = (
  context: StepEndedContext,
  options: StepEndedOptions,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const command = new StepEnded({
        opId: options.opId,
        grantId: options.grantId,
      })
      yield* requireAllowed(
        command,
        foldSession(read.events).state,
        ownerChecks(false, []),
      )
      const endedAt = yield* Clock.currentTimeMillis
      const ended = new StepEndedByOwner({
        opId: options.opId,
        grantId: options.grantId,
        endedAt,
      })
      yield* capabilities.log.append(read.position, [ended])
      return ended
    }),
  )

/**
 * `session close --abandoned | --interrupted | --unconverged [--note]`: runs the settle
 * step, then, if the close rules allow it, appends `SessionClosed` and a
 * `WaiverExpired` for every armed waiver in one batch. It releases no
 * hold, deletes no file and changes no grant except through settlement.
 */
export const closeSession = (context: ExitContext, options: CloseOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities, settings } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const fold = foldSession(read.events)
      const command = new SessionClose({ how: options.how })
      yield* requireUnheld(command, fold.state, ownerChecks(false, []))
      yield* applySettle(capabilities.ledger, read.events, settings.project)
      yield* requireAllowed(command, fold.state, ownerChecks(false, []))
      const session = yield* Effect.fromOption(openSessionOf(fold.state))
      const closed = new SessionClosed({
        sessionId: session.opened.sessionId,
        how: options.how,
        note: options.note,
        attests: Option.none(),
      })
      yield* capabilities.log.append(read.position, [
        closed,
        ...waiverExpiries(fold),
      ])
      return closed
    }),
  )

/** A `WaiverExpired` for every armed waiver, which every close appends (plan "Close rules"). */
export const waiverExpiries = (
  fold: SessionFold,
): ReadonlyArray<WaiverExpired> =>
  Arr.map(
    Arr.getSomes(Record.values(fold.armedWaivers)),
    (waiverId) => new WaiverExpired({ waiverId }),
  )
