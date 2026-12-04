// `retry --note <reason> --attest` (v0.2.0 design, "Retry", "The
// restore"; dogfood-8b owner ruling 7): in an `Interrupted` session with
// exactly one ended attempt, restores the worktree to the tree that
// attempt started from and withdraws it, so the session returns to the
// state before its `Intended`. It runs in the order `back-up` shares
// (restore-command.ts), under the project lock:
//
// 1. The command rules: a back-up's hold first, from the log alone before
//    the worktree check can fail (owner finding F1); then the state,
//    `--attest`, the startup worktree check, and the attempt's
//    `SnapshotKept(KeptAtStart)` read from the log, whose tree and
//    `info/exclude` digest are the restore's target.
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
import { Effect, Option, Schema } from "effect"
import {
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  type SnapshotKept,
  StepRetried,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { KeptAtStart } from "../domain/kept-points.ts"
import { Retry } from "../domain/session-commands.ts"
import type {
  OpenSession,
  RestoreRequest,
  SessionState,
} from "../domain/session-state.ts"
import { retriedAttempt } from "../features/command-rules-restore.ts"
import { keptAt, keptSnapshotsIn } from "../features/kept-trees.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { runRestore } from "./restore-command.ts"
import type { SessionContext } from "./session-context.ts"
import { RetryHeld, RetryRefused } from "./session-errors.ts"

/** The result events after which `retry` holds the session. */
type RetryHeldEvent = RetryIncomplete | RetryUnverified

/** The owner's options for `retry`. */
export interface RetryOptions {
  /** `--note`: why the owner retries; the CLI refuses an empty or blank one. */
  readonly note: string
  /**
   * `--attest`: quiescence and inspection (decision P12); the CLI refuses
   * `retry` without it.
   */
  readonly attest: boolean
}

/**
 * Runs `retry` (see the module comment) and returns its `StepRetried`.
 * Fails with `CommandRefused` when the rules refuse, `RetryRefused` when
 * the pre-check does, `RetryHeld` after appending an incomplete or
 * unverified result, and with a capability's failure otherwise.
 */
export const retry = (context: SessionContext, options: RetryOptions) =>
  runRestore(context, {
    command: new Retry(),
    attested: options.attest,
    kept: keptStartOf,
    keptChecks: (kept) => ({ keptStart: kept, keptTarget: Option.none() }),
    heldOf: heldRetry,
    requestOf: (session, state, kept) =>
      requestOf(session, state, kept, options.note),
    restored: ({ sessionId, endedOpId }) =>
      new StepRetried({ sessionId, endedOpId }),
    onRestored: () => Effect.void,
    incomplete: (
      { sessionId, endedOpId },
      { paths, messages },
    ): RetryHeldEvent =>
      new RetryIncomplete({ sessionId, endedOpId, paths, messages }),
    unverified: ({ sessionId, endedOpId }, { reason }): RetryHeldEvent =>
      new RetryUnverified({ sessionId, endedOpId, reason }),
    refused: (refusal) => new RetryRefused({ refusal }),
    holding: (event) => new RetryHeld({ event }),
  })

/**
 * The open session's `SnapshotKept(KeptAtStart)` of the ended attempt in
 * `state`, the latest if more than one; none when there is no attempt to
 * retry or its start was not kept. `retry`'s rules read it as `keptStart`,
 * and `next` reads it for the same verdict (dogfood-14 owner ruling 1).
 */
export const keptStartOf = (
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): Option.Option<SnapshotKept> =>
  Option.flatMap(
    Option.product(openSessionOf(state), retriedAttempt(state)),
    ([session, attempt]) =>
      keptAt(
        session,
        new KeptAtStart({ opId: attempt.intent.opId }),
        keptSnapshotsIn(events),
      ),
  )

/** The retry request a held restore is, if it is a retry's. */
const heldRetry = (request: RestoreRequest): Option.Option<RetryRequested> =>
  Schema.is(RetryRequested)(request) ? Option.some(request) : Option.none()

/**
 * A fresh request to restore the ended attempt's kept start tree, with the
 * owner's note.
 */
const requestOf = (
  session: OpenSession,
  state: SessionState,
  kept: SnapshotKept,
  note: string,
): Option.Option<RetryRequested> =>
  Option.map(
    retriedAttempt(state),
    (attempt) =>
      new RetryRequested({
        sessionId: session.opened.sessionId,
        endedOpId: attempt.intent.opId,
        tree: kept.tree,
        excludeDigest: kept.excludeDigest,
        note,
      }),
  )
