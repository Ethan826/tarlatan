// The owner's `session open`: the one session command that reads the task
// file, runs git and keeps a ref, so its steps stand apart from the exits.
import { Array as Arr, Effect, Option, Result } from "effect"
import { Approved, PolicyRecorded, SessionOpened } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { Revision, TrancheId } from "../domain/ids.ts"
import { KeptAtOpen } from "../domain/kept-points.ts"
import { SessionId, SessionOpen, Sha256 } from "../domain/session.ts"
import { foldSession } from "../features/session.ts"
import { openedPolicy } from "../features/session-policy.ts"
import { taskReviewCheck } from "../features/task-review-check.ts"
import { taskReviewCheckLines } from "../format/task-review-check.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import {
  type LogRead,
  holdsNow,
  ownerChecks,
  readLog,
  requireAllowed,
  requireUnheld,
} from "./command-start.ts"
import { recordedWorktree, worktreeReading } from "./worktree-reading.ts"
import { type SessionContext } from "./session-context.ts"
import { WorktreeUnready } from "./session-git.ts"
import { taskFileOf } from "./task-review-paths.ts"

/** The owner's options for `session open`. */
export interface OpenOptions {
  readonly tranche: TrancheId
  /** The task file to copy into the state directory and record. */
  readonly taskFile: string
  /**
   * The command with the policy flags as given (dogfood-24 owner ruling
   * 4); one with none of them when absent.
   */
  readonly command?: SessionOpen
}

/** What the opening batch is made of. */
interface OpenBatch {
  readonly opened: SessionOpened
  readonly policy: PolicyRecorded
  readonly kept: ProjectEvent
  readonly head: Revision
  readonly reviewed: Effect.Success<ReturnType<typeof taskReviewed>>
}

/**
 * `session open`: with no session open, the worktree check passing and
 * no non-quota hold, reads the task file once, as `task ruling add` reads
 * it (resolved, a regular file, no byte cap; `NotARegularFile`
 * otherwise), checks it against its task reviews and rulings
 * (`taskReviewCheck`; dogfood-18 owner ruling 4), publishes a copy of
 * those bytes in the state directory, takes a snapshot of the worktree on
 * its HEAD (the base to be) and keeps it on
 * `refs/tarlatan/<sessionId>/open`, then appends [`SessionOpened`,
 * `PolicyRecorded` (the flags over the configuration's `clients` over the
 * default; dogfood-24 owner rulings 2 and 4), a `RulingAdded` for each
 * task ruling in force, `TaskReviewChecked` when one is recorded,
 * `SnapshotKept(KeptAtOpen)`, `Approved`] for the tranche at that HEAD in
 * one batch (dogfood-8 owner rulings 3 and 4). `PolicyRecorded` needs log
 * format 5, so the open raises a log below 5 to 5 (dogfood-24 owner ruling
 * 15).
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
      yield* context.capabilities.lock
      const read = yield* readLog(context.capabilities.log)
      const head = yield* admittedHead(context, read)
      const identity = yield* worktreeIdentity(read.events)
      const reviewed = yield* taskReviewed(context, read.events, options, head)
      const { sessionId } = reviewed
      const published = yield* publishedTask(context, reviewed)
      const kept = yield* context.capabilities
        .keeper(identity)
        .takeAndKeep({ sessionId, point: new KeptAtOpen(), base: head })
      const opened = new SessionOpened({
        sessionId,
        tranche: options.tranche,
        ...published,
        baseRevision: head,
        worktree: identity,
      })
      yield* appendedOpen(context, read, {
        opened,
        policy: policyRecorded(context, sessionId, commandOf(options)),
        kept,
        head,
        reviewed,
      })
      return opened
    }),
  )

/** The command `options` carry, or one with no policy flag. */
const commandOf = (options: OpenOptions): SessionOpen =>
  Option.getOrElse(
    Option.fromNullishOr(options.command),
    () => new SessionOpen(),
  )

/**
 * The session's `PolicyRecorded` (dogfood-24 owner rulings 2 and 4): the
 * flags of `command` resolved over the configuration's `clients`, which
 * resolved over the default, with each field's source.
 */
const policyRecorded = (
  context: SessionContext,
  sessionId: SessionId,
  command: SessionOpen,
) => {
  const { policy, sources } = openedPolicy(context.settings.clients, command)
  return new PolicyRecorded({ sessionId, policy, sources })
}

/**
 * The HEAD the worktree check passed on, once no session is open and no
 * non-quota hold stands: the open rules asked twice, before and after the
 * worktree and the holds are read (plan "Commands and their
 * prerequisites").
 */
const admittedHead = (context: SessionContext, read: LogRead) =>
  Effect.gen(function* () {
    const { state } = foldSession(read.events)
    yield* requireUnheld(new SessionOpen(), state, ownerChecks(true, []))
    const worktree = yield* worktreeReading(context, read.events)
    const holds = yield* holdsNow(context, read)
    yield* requireAllowed(
      new SessionOpen(),
      state,
      ownerChecks(Result.isSuccess(worktree.verdict), holds),
    )
    return yield* Effect.mapError(
      Effect.fromResult(worktree.verdict),
      (reason) => new WorktreeUnready({ reason }),
    )
  })

/** The recorded supervisor worktree's identity, or no such element. */
const worktreeIdentity = (events: ReadonlyArray<ProjectEvent>) =>
  Effect.map(Effect.fromOption(recordedWorktree(events)), (recorded) => ({
    path: recorded.path,
    gitDir: recorded.gitDir,
    commonDir: recorded.commonDir,
  }))

/**
 * The task file read once, a new session id, and the task review check
 * against the log's task reviews and rulings (`taskReviewCheck`, dogfood-18
 * owner ruling 4); fails with `TaskNotReviewed` when one is required.
 */
const taskReviewed = (
  context: SessionContext,
  events: ReadonlyArray<ProjectEvent>,
  options: OpenOptions,
  head: Revision,
) =>
  Effect.gen(function* () {
    const { capabilities, settings } = context
    const task = yield* taskFileOf(
      capabilities.inspectPath,
      options.taskFile,
      Option.none(),
    )
    const sessionId = SessionId.make(yield* capabilities.newId)
    const checked = yield* Effect.fromResult(
      taskReviewCheck(events, {
        sessionId,
        taskPath: task.path,
        taskSha256: Sha256.make(sha256Of(task.bytes)),
        headNow: head,
        required: settings.taskReview.required,
      }),
    )
    return { task, sessionId, checked }
  })

/** Publishes a copy of the task's bytes in the state directory. */
const publishedTask = (
  context: SessionContext,
  reviewed: {
    readonly sessionId: SessionId
    readonly task: { readonly bytes: Uint8Array }
  },
) =>
  Effect.gen(function* () {
    const { stateDir } = context.settings
    const taskPath = `${stateDir}/${reviewed.sessionId}.task.md`
    const taskSha256 = yield* context.capabilities.stateFiles.publish(
      taskPath,
      reviewed.task.bytes,
    )
    return { taskPath, taskSha256 }
  })

/**
 * Appends [`SessionOpened`, `PolicyRecorded`, the task rulings in force,
 * `TaskReviewChecked` when one is recorded, the kept snapshot, `Approved`]
 * in one batch, then sends the check's lines to `warn`, the command's
 * error output.
 */
const appendedOpen = (
  context: SessionContext,
  read: LogRead,
  batch: OpenBatch,
) =>
  Effect.gen(function* () {
    const { checked } = batch.reviewed
    const check = Option.toArray(checked.check)
    const approved = new Approved({
      tranche: batch.opened.tranche,
      revision: batch.head,
      permits: [],
      base: Option.none(),
    })
    yield* context.capabilities.log.append(read.position, [
      batch.opened,
      batch.policy,
      ...checked.copies,
      ...check,
      batch.kept,
      approved,
    ])
    yield* Effect.forEach(
      Arr.flatMap(check, taskReviewCheckLines),
      context.capabilities.warn,
      { discard: true },
    )
  })
