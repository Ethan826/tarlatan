// What a restore command brings to the shared order, as types: how it
// finds its kept snapshot, its result events and its errors. Apart from
// the order itself, which only runs them.
import type { Effect, Option } from "effect"
import type { SnapshotKept } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type {
  RestoreIncomplete,
  RestoreRefused,
  RestoreUnverified,
} from "../domain/restore.ts"
import type { SessionCommand } from "../domain/session.ts"
import type {
  OpenSession,
  RestoreRequest,
  SessionState,
} from "../domain/session-state.ts"
import type { CommandChecks } from "../features/command-checks.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"

/**
 * What a restore command brings for finding and requesting its kept
 * snapshot: where the rules read it, and its own held and fresh request.
 */
export interface RestoreFinding<Request extends RestoreRequest> {
  /**
   * The kept snapshot the restore targets, read from the log in `state`; none
   * when it was not kept.
   */
  readonly kept: (
    events: ReadonlyArray<ProjectEvent>,
    state: SessionState,
  ) => Option.Option<SnapshotKept>
  /** The checks field the rules read the kept snapshot from. */
  readonly keptChecks: (
    kept: Option.Option<SnapshotKept>,
  ) => Pick<CommandChecks, "keptStart" | "keptTarget">
  /**
   * This command's request, if `request`, the one holding the session, is one.
   */
  readonly heldOf: (request: RestoreRequest) => Option.Option<Request>
  /** A fresh request for the restore of `kept` in `session` and `state`. */
  readonly requestOf: (
    session: OpenSession,
    state: SessionState,
    kept: SnapshotKept,
  ) => Option.Option<Request>
}

/** What a restore command brings for its three result events. */
export interface RestoreEvents<
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
> {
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
  /**
   * The result event of an incomplete restore for `request`, with its paths and
   * messages.
   */
  readonly incomplete: (request: Request, verdict: RestoreIncomplete) => Held
  /**
   * The result event of an unverified restore for `request`, with its reason.
   */
  readonly unverified: (request: Request, verdict: RestoreUnverified) => Held
}

/** What a restore command brings for its two errors. */
export interface RestoreErrors<Held extends ProjectEvent, Refused, Holding> {
  /**
   * The command's error when the pre-check refuses, such as `RetryRefused` or
   * `BackUpRefused`.
   */
  readonly refused: (refusal: RestoreRefused) => Refused
  /**
   * The command's error after an incomplete or unverified result, such as
   * `RetryHeld` or `BackUpHeld`.
   */
  readonly holding: (event: Held) => Holding
}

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
>
  extends
    RestoreFinding<Request>,
    RestoreEvents<Request, Done, Held>,
    RestoreErrors<Held, Refused, Holding> {
  readonly command: SessionCommand
  readonly attested: boolean
}
