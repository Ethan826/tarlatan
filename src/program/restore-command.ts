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
import type { LogPosition, ProjectEvent } from "../domain/events.ts"
import type { RestoreResult } from "../domain/restore.ts"
import type { RestoreRequest } from "../domain/session-state.ts"
import type { RestoreTarget } from "./restore.ts"
export type {
  RestoreCommand,
  RestoreErrors,
  RestoreEvents,
  RestoreFinding,
} from "./restore-command-shape.ts"
import type { RestoreCommand } from "./restore-command-shape.ts"
import { type Admitted, admit } from "./restore-admission.ts"
import type { SessionContext } from "./session-context.ts"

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
      yield* context.capabilities.lock
      const admitted = yield* admit(context, restore)
      return yield* restoreAdmitted(context, restore, admitted)
    }),
  )

/**
 * Steps 3 to 6 for an admitted command: the pre-check, the request, the
 * restore's steps, what the command publishes, and the one result event.
 */
const restoreAdmitted = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  context: SessionContext,
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
  admitted: Admitted<Request>,
) =>
  Effect.gen(function* () {
    const { capabilities } = context
    const target = targetOf(admitted.request)
    const restorer = capabilities.restorer(admitted.session.opened.worktree)
    const base = admitted.session.opened.baseRevision
    const refusal = yield* restorer.precheck(base, target)
    if (Option.isSome(refusal))
      return yield* Effect.fail(restore.refused(refusal.value))
    const position = yield* requestPosition(context, admitted)
    const result = resultOf(
      restore,
      admitted.request,
      yield* restorer.apply(base, target),
    )
    return yield* recordedResult(context, restore, admitted, {
      position,
      result,
    })
  })

/** The log position after the request and the result of the restore. */
interface Restored<Done, Held> {
  readonly position: LogPosition
  readonly result: Result.Result<Done, Held>
}

/**
 * Publishes what the command publishes once the restore is complete, then
 * appends the one result event; an incomplete or unverified result then
 * fails with the command's held error.
 */
const recordedResult = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  context: SessionContext,
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
  admitted: Admitted<Request>,
  restored: Restored<Done, Held>,
) =>
  Effect.gen(function* () {
    yield* Option.match(Result.getSuccess(restored.result), {
      onNone: () => Effect.void,
      onSome: (done) => restore.onRestored(admitted.session, done),
    })
    yield* context.capabilities.log.append(restored.position, [
      Result.merge(restored.result),
    ])
    return yield* Effect.fromResult(
      Result.mapError(restored.result, restore.holding),
    )
  })

/** Appends the request (intent before effect) unless a held one exists. */
const requestPosition = <Request extends RestoreRequest>(
  context: SessionContext,
  admitted: Admitted<Request>,
) =>
  admitted.held
    ? Effect.succeed(admitted.read.position)
    : context.capabilities.log.append(admitted.read.position, [
        admitted.request,
      ])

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

/**
 * The restore's target: the request's tree and the `info/exclude` digest kept
 * with it.
 */
const targetOf = (request: RestoreRequest): RestoreTarget => ({
  tree: request.tree,
  excludeDigest: request.excludeDigest,
})
