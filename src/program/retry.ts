// `retry --note <reason> --attest` (v0.2.0 design, "Retry", "The
// restore"; dogfood-8b owner ruling 7): in an `Interrupted` session with
// exactly one ended attempt, restores the worktree to the tree that
// attempt started from and withdraws it, so the session returns to the
// state before its `Intended`. Under the project lock, in order:
//
// 1. The command rules: a back-up's hold first, from the log alone before
//    the worktree check can fail (owner finding F1); then the state,
//    `--attest`, the startup worktree check, and the attempt's `SnapshotKept(KeptAtStart)` read from the
//    log, whose tree and `info/exclude` digest are the restore's target.
// 2. The restore's pre-check; a refusal appends nothing and fails with
//    `RetryRefused`.
// 3. `RetryRequested` (intent before effect), unless a retry is already
//    held: a rerun, or the redo after a crash, appends no second request
//    and restores the held request's target.
// 4. The restore's steps and verdict.
// 5. One result event: `StepRetried`, returned; or `RetryIncomplete` or
//    `RetryUnverified`, after which the command fails with `RetryHeld`.
//
// Nothing here launches: the owner launches the retried step afterwards,
// with a fresh opId and fresh refs.
import { Array as Arr, Effect, Match, Option, Result, Schema } from "effect"
import {
  type ProjectEvent,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  SnapshotKept,
  StepRetried,
} from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import { KeptAtStart } from "../domain/kept-snapshots.ts"
import type { RestoreResult } from "../domain/restore.ts"
import { Retry, type SessionId } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { retriedAttempt } from "../features/command-rules.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { ownerChecks, readLog, requireAllowed, requireUnheld, worktreeReading } from "./command-start.ts"
import type { RestoreTarget } from "./restore.ts"
import type { SessionContext } from "./session-context.ts"
import { RetryHeld, RetryRefused } from "./session-errors.ts"

/** The owner's options for `retry`. */
export interface RetryOptions {
  /** `--note`: why the owner retries; the CLI refuses an empty or blank one. */
  readonly note: string
  /** `--attest`: quiescence and inspection (decision P12); the CLI refuses `retry` without it. */
  readonly attest: boolean
}

/**
 * Runs `retry` (see the module comment) and returns its `StepRetried`.
 * Fails with `CommandRefused` when the rules refuse, `RetryRefused` when
 * the pre-check does, `RetryHeld` after appending an incomplete or
 * unverified result, and with a capability's failure otherwise.
 */
export const retry = (context: SessionContext, options: RetryOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const { state } = foldSession(read.events)
      const ended = retriedAttempt(state)
      const keptStart = Option.flatMap(ended, (attempt) => keptStartOf(read.events, attempt.intent.opId))
      const owner = { attested: options.attest, keptStart }
      yield* requireUnheld(new Retry(), state, { ...ownerChecks(true, []), ...owner })
      const worktree = yield* worktreeReading(context, read.events)
      yield* requireAllowed(new Retry(), state, { ...ownerChecks(Result.isSuccess(worktree.verdict), []), ...owner })
      const session = yield* Effect.fromOption(openSessionOf(state))
      const endedOpId = (yield* Effect.fromOption(ended)).intent.opId
      const kept = yield* Effect.fromOption(keptStart)
      const held = heldRetry(session)
      const target = Option.getOrElse(Option.map(held, targetOf), () => targetOf(kept))
      const restorer = capabilities.restorer(session.opened.worktree)
      const base = session.opened.baseRevision
      const refusal = yield* restorer.precheck(base, target)
      if (Option.isSome(refusal)) return yield* new RetryRefused({ refusal: refusal.value })
      const { sessionId } = session.opened
      const request = new RetryRequested({ sessionId, endedOpId, ...target, note: options.note })
      const position = Option.isSome(held) ? read.position : yield* capabilities.log.append(read.position, [request])
      const result = resultOf(sessionId, endedOpId, yield* restorer.apply(base, target))
      yield* capabilities.log.append(position, [result])
      return yield* Schema.is(StepRetried)(result) ? Effect.succeed(result) : Effect.fail(new RetryHeld({ event: result }))
    }),
  )

/** The `SnapshotKept(KeptAtStart)` of attempt `opId` in the log, the latest if more than one. */
const keptStartOf = (events: ReadonlyArray<ProjectEvent>, opId: OpId): Option.Option<SnapshotKept> =>
  Arr.findLast(
    Arr.filter(events, Schema.is(SnapshotKept)),
    (kept) => Schema.is(KeptAtStart)(kept.point) && kept.point.opId === opId,
  )

/** The retry request the session is held by, if a retry holds it. */
const heldRetry = (session: OpenSession): Option.Option<RetryRequested> =>
  Option.flatMap(session.heldRestore, (held) =>
    Schema.is(RetryRequested)(held.request) ? Option.some(held.request) : Option.none(),
  )

/** The restore's target: a kept tree and the digest kept with it. */
const targetOf = (kept: { readonly tree: RestoreTarget["tree"]; readonly excludeDigest: RestoreTarget["excludeDigest"] }): RestoreTarget => ({
  tree: kept.tree,
  excludeDigest: kept.excludeDigest,
})

/** The result event of the restore's verdict, with the restore's paths, messages or reason. */
const resultOf = (
  sessionId: SessionId,
  endedOpId: OpId,
  verdict: RestoreResult,
): StepRetried | RetryIncomplete | RetryUnverified =>
  Match.valueTags(verdict, {
    Restored: () => new StepRetried({ sessionId, endedOpId }),
    RestoreIncomplete: (incomplete) =>
      new RetryIncomplete({ sessionId, endedOpId, paths: incomplete.paths, messages: incomplete.messages }),
    RestoreUnverified: (unverified) => new RetryUnverified({ sessionId, endedOpId, reason: unverified.reason }),
  })
