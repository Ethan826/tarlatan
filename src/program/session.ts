// The owner's session commands that launch nothing (plan "Commands and
// their prerequisites", "Settlement for owner-ended steps", "Close
// rules"): `session open`, `step-ended` and `session close --abandoned |
// --interrupted | --unconverged`. Each takes the lock, reads the log, asks
// the command rules, and appends one batch. Open needs the worktree check
// and no non-quota hold, and keeps the tree it opens on by ref before its
// batch (dogfood-8); step-ended and close need neither and run no git, so
// the owner's exits stay open when the worktree or a client is broken and
// keep the session's refs. `status` is in status.ts.
import { Array as Arr, Clock, Effect, Option, Record } from "effect"
import {
  SessionClosed,
  StepEndedByOwner,
  WaiverExpired,
} from "../domain/events.ts"
import type { GrantId, OpId } from "../domain/ids.ts"
import { type CloseKind, SessionClose, StepEnded } from "../domain/session.ts"
import type { SessionFold } from "../domain/session-state.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { applySettle } from "./admission.ts"
import {
  ownerChecks,
  readLog,
  requireAllowed,
  requireUnheld,
} from "./command-start.ts"
import {
  type SessionCapabilities,
  type SessionSettings,
} from "./session-context.ts"
export { openSession } from "./session-open.ts"
export type { OpenOptions } from "./session-open.ts"

/** The owner's options for `session close`. */
export interface CloseOptions {
  /**
   * `abandoned`, `interrupted` or `unconverged`; `finished` is `closeFinished`
   * in handoff.ts.
   */
  readonly how: CloseKind
  readonly note: string
}

/**
 * What the owner's exits, `step-ended` and `session close --abandoned |
 * --interrupted | --unconverged`, run over: the log, the ledger, the lock and
 * the project, and nothing that runs git (re-review R02; plan "Commands
 * and their prerequisites"). A `SessionContext` is one, so a test may pass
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
 * `session close --abandoned | --interrupted | --unconverged [--note]`: runs
 * the settle step, then, if the close rules allow it, appends `SessionClosed`
 * and a `WaiverExpired` for every armed waiver in one batch. It releases no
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

/**
 * A `WaiverExpired` for every armed waiver, which every close appends (plan
 * "Close rules").
 */
export const waiverExpiries = (
  fold: SessionFold,
): ReadonlyArray<WaiverExpired> =>
  Arr.map(
    Arr.getSomes(Record.values(fold.armedWaivers)),
    (waiverId) => new WaiverExpired({ waiverId }),
  )
