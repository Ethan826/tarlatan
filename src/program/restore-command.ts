// The locked order `retry` and `back-up` share (v0.2.0 design, "The
// restore"; dogfood-8b owner ruling 7; dogfood-8c owner rulings 7 to 9).
// Each command brings its own names, events and errors; the order, the
// rerun and the step from the restore's verdict to one result event live
// here once. Under the project lock, in order:
//
// 1. The command's hold, from the log alone, before the worktree check can
//    fail (owner finding F1; review I4); then, for `back-up`, its state,
//    target and `--attest` rules, also before the worktree check
//    (dogfood-8c owner finding F1 and F1 of its correction).
// 2. The command rules, with the startup worktree check, the owner's
//    `--attest` and the kept snapshot the restore targets, read from the log.
// 3. The restore's pre-check: a refusal appends nothing, touches nothing
//    and fails with the command's refusal error; a held session stays held.
// 4. The request (intent before effect), unless a request of this command
//    holds the session: a rerun, or the redo after a crash, appends none
//    and restores the held request's tree and `info/exclude` digest.
// 5. The restore's steps and its verdict; once it is complete, what the
//    command publishes with it (a back-up to a review: that review's
//    findings draft), before the result, so a failure leaves the session
//    held and the rerun publishes again.
// 6. One result event from the verdict: a complete restore's, returned; an
//    incomplete or unverified one's, after which the command fails with
//    its held error.
import { Effect, Match, Option, Result } from "effect"
import type { ProjectEvent, SnapshotKept } from "../domain/events.ts"
import type {
  RestoreIncomplete,
  RestoreRefused,
  RestoreResult,
  RestoreUnverified,
} from "../domain/restore.ts"
import type { SessionCommand } from "../domain/session.ts"
import type {
  OpenSession,
  RestoreRequest,
  SessionState,
} from "../domain/session-state.ts"
import type { CommandChecks } from "../features/command-rules.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import {
  type LogRead,
  ownerChecks,
  readLog,
  requireAllowed,
  requireFromLog,
  requireUnheld,
  worktreeReading,
} from "./command-start.ts"
import type { StateFileFailed } from "../runtime/state-files.ts"
import type { RestoreTarget } from "./restore.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * What one restore command brings to the shared order: the command the
 * rules decide, the owner's `--attest`, how it finds the kept snapshot it
 * restores and where the rules read it, how it recognizes its own held
 * request, how it builds a fresh request, its three result events (`Done`
 * on success, `Held` otherwise; the step from a verdict to one of them
 * lives here, in `resultOf`), what it publishes once the restore is
 * complete, and its two errors.
 */
export interface RestoreCommand<
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
> {
  readonly command: SessionCommand
  readonly attested: boolean
  /** The kept snapshot the restore targets, read from the log in `state`; none when it was not kept. */
  readonly kept: (
    events: ReadonlyArray<ProjectEvent>,
    state: SessionState,
  ) => Option.Option<SnapshotKept>
  /** The checks field the rules read the kept snapshot from. */
  readonly keptChecks: (
    kept: Option.Option<SnapshotKept>,
  ) => Pick<CommandChecks, "keptStart" | "keptTarget">
  /** This command's request, if `request`, the one holding the session, is one. */
  readonly heldOf: (request: RestoreRequest) => Option.Option<Request>
  /** A fresh request for the restore of `kept` in `session` and `state`. */
  readonly requestOf: (
    session: OpenSession,
    state: SessionState,
    kept: SnapshotKept,
  ) => Option.Option<Request>
  /** The result event of a complete restore for `request`. */
  readonly restored: (request: Request) => Done
  /**
   * What the command publishes once its restore is complete and before
   * `done` is appended, such as a back-up's findings draft; a failure
   * leaves the request without a result, so the rerun redoes it.
   */
  readonly onRestored: (
    session: OpenSession,
    done: Done,
  ) => Effect.Effect<void, StateFileFailed>
  /** The result event of an incomplete restore for `request`, with its paths and messages. */
  readonly incomplete: (request: Request, verdict: RestoreIncomplete) => Held
  /** The result event of an unverified restore for `request`, with its reason. */
  readonly unverified: (request: Request, verdict: RestoreUnverified) => Held
  /** The command's error when the pre-check refuses, such as `RetryRefused` or `BackUpRefused`. */
  readonly refused: (refusal: RestoreRefused) => Refused
  /** The command's error after an incomplete or unverified result, such as `RetryHeld` or `BackUpHeld`. */
  readonly holding: (event: Held) => Holding
}

/** What the rules allowed under the lock: the log as read, the open session and its request. */
interface Admitted<Request> {
  readonly read: LogRead
  readonly session: OpenSession
  readonly held: boolean
  readonly request: Request
}

/**
 * Runs a restore command in the shared order (see the module comment) and
 * returns its complete result. Fails with `CommandRefused` when the rules
 * refuse, with the command's refusal error when the pre-check does, with
 * its held error after appending an incomplete or unverified result, and
 * with a capability's failure otherwise.
 */
export const runRestore = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  context: SessionContext,
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const admitted = yield* admit(context, restore)
      const target = targetOf(admitted.request)
      const restorer = capabilities.restorer(admitted.session.opened.worktree)
      const base = admitted.session.opened.baseRevision
      const refusal = yield* restorer.precheck(base, target)
      if (Option.isSome(refusal))
        return yield* Effect.fail(restore.refused(refusal.value))
      const { read } = admitted
      const position = admitted.held
        ? read.position
        : yield* capabilities.log.append(read.position, [admitted.request])
      const result = resultOf(
        restore,
        admitted.request,
        yield* restorer.apply(base, target),
      )
      yield* Option.match(Result.getSuccess(result), {
        onNone: () => Effect.void,
        onSome: (done) => restore.onRestored(admitted.session, done),
      })
      yield* capabilities.log.append(position, [Result.merge(result)])
      return yield* Effect.fromResult(Result.mapError(result, restore.holding))
    }),
  )

/**
 * Steps 1 and 2 under the lock: the log read, the hold and the rules that
 * read the log alone judged from it, then the rules with the worktree
 * check; the request is the held one of this command, or, only when none
 * is held, a fresh one for the kept snapshot, so a rerun's own options
 * (its note) never build a request.
 */
const admit = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  context: SessionContext,
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const { state } = foldSession(read.events)
    const kept = restore.kept(read.events, state)
    const owner = { attested: restore.attested, ...restore.keptChecks(kept) }
    const presumed = { ...ownerChecks(true, []), ...owner }
    yield* requireUnheld(restore.command, state, presumed)
    yield* requireFromLog(restore.command, state, presumed)
    const worktree = yield* worktreeReading(context, read.events)
    yield* requireAllowed(restore.command, state, {
      ...ownerChecks(Result.isSuccess(worktree.verdict), []),
      ...owner,
    })
    const session = yield* Effect.fromOption(openSessionOf(state))
    const held = Option.flatMap(session.heldRestore, (holding) =>
      restore.heldOf(holding.request),
    )
    const fresh = () =>
      Option.flatMap(kept, (snapshot) =>
        restore.requestOf(session, state, snapshot),
      )
    const request = yield* Effect.fromOption(Option.orElse(held, fresh))
    return {
      read,
      session,
      held: Option.isSome(held),
      request,
    } satisfies Admitted<Request>
  })

/**
 * The result event of `verdict` for `request`: the command's complete
 * result on success, its incomplete or unverified one otherwise (owner
 * ruling 9: the step from the verdict to one event lives in one place).
 */
const resultOf = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
  request: Request,
  verdict: RestoreResult,
): Result.Result<Done, Held> =>
  Match.valueTags(verdict, {
    Restored: () => Result.succeed(restore.restored(request)),
    RestoreIncomplete: (incomplete) =>
      Result.fail(restore.incomplete(request, incomplete)),
    RestoreUnverified: (unverified) =>
      Result.fail(restore.unverified(request, unverified)),
  })

/** The restore's target: the request's tree and the `info/exclude` digest kept with it. */
const targetOf = (request: RestoreRequest): RestoreTarget => ({
  tree: request.tree,
  excludeDigest: request.excludeDigest,
})
