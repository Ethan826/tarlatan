// The owner's handoff commands that launch nothing (plan "Slice A2",
// "Close rules"): `reject [--note]` and `session close --finished --attest
// [--without-gate] [--note]`. Each takes the lock, reads the log, asks the
// command rules and appends one batch. `reject` needs only a usable attempt
// awaiting its handoff and appends [`HandoffRejected`]; afterwards only
// `ruling add`, `rounds grant` and `close --abandoned` remain.
//
// `close --finished` checks in this order, as the code runs it (dogfood-22
// review 8 F1, carried as dogfood-23 owner ruling 13):
// 0. Before the lock, with `--without-gate`, that the note is a
//    `ChangeNote` (`WaiverNoteInvalid`, which the facade's exit 2 keeps
//    any owner from reaching; dogfood-23 correction 2, finding F4).
// 1. From the log alone, before any observation: a held restore that does
//    not let the close run, then what the log alone refuses, which is a
//    current tree never kept (`CurrentTreeUnknown`, dogfood-22 owner ruling
//    6), the gate (`GateReviewOwed` while no gate review stands, or
//    `NoGateOwed` for `--without-gate` while one stands; dogfood-23 owner
//    rulings 7 and 20), and, with `checks` configured, the check gate
//    (`CheckRequired` with no completed check or waiver of the session on
//    the current tree, which `--without-gate` does not skip; dogfood-27
//    rulings 1 and 2). When one of those refuses, every rule is judged
//    with every observation presumed to pass, so the state, the gate,
//    `--attest` and the unknown tree are reported together; otherwise none
//    of them is reported here.
// 2. The settle step.
// 3. Every rule with the snapshot awaited and no HEAD: the state, the gate
//    and `--attest` among them.
// 4. The worktree's HEAD, read with `git rev-parse HEAD` alone through the
//    runner pinned to the session's recorded identity, with no identity or
//    attribute check; a HEAD moved from the session's base is refused
//    (`HeadMoved`, owner ruling of 2026-11-23), and a read that fails keeps
//    its own failure.
// 5. The attribute check again and the snapshot; the rules judge it, so it
//    must be in the accepted set, the reviewed tree or one that changes
//    logged since the review reached (else `TreeChanged`; dogfood-25 owner
//    ruling 1), and equal the session's current tree (else `Drift`).
// A close refused at 1 to 4 stages nothing, and a refusal appends nothing.
// With every rule passed it appends [`ReviewChecked`, with the changes
// logged since the review when the snapshot is not the reviewed tree,
// `GateWaived` with `--without-gate`, `SessionClosed`] and a
// `WaiverExpired` for every armed waiver (close-batch.ts), and prints the
// `SessionClosed` with its `check` on the final tree when `checks` is
// configured (dogfood-27 ruling 7) and `postReviewChanges` (dogfood-25
// owner ruling 6).
// After its batch it deletes the session's kept
// refs (dogfood-8); a ref left fails the command with `KeptRefsRemain`,
// though the close stands. In a repository whose ref storage is not files,
// a dangling symbolic ref may remain unreported, and status reports the
// listing as incomplete (review 3 F3).
import { Array as Arr, Effect, Option } from "effect"
import { HandoffRejected } from "../domain/events.ts"
import { KeptRefsRemain } from "../domain/kept-ref-errors.ts"
import { CloseKinds, Reject, SessionClose } from "../domain/session.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import { Clients } from "../domain/clients.ts"
import { SnapshotObserved } from "../features/command-checks.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { applySettle } from "./admission.ts"
import { finishedBatch, waiverNoteOf } from "./close-batch.ts"
import {
  type LogRead,
  ownerChecks,
  presumedChecks,
  readLog,
  requireAllowed,
  requireLogPhase,
} from "./command-start.ts"
import { awaitedHandoff, takeSnapshot } from "./handoff-facts.ts"
import { checkFactsOf } from "./attempt-checks.ts"
import { standingCheckOn } from "../features/check-shown.ts"
import type { SessionContext } from "./session-context.ts"

/** The owner's options for `reject`. */
export interface RejectOptions {
  /** Why the owner rejects the handoff; empty when none was given. */
  readonly note: string
}

/** The owner's options for `session close --finished`. */
export interface FinishOptions {
  readonly note: string
  /**
   * `--attest`: quiescence and inspection since the last attempt (decision
   * P12).
   */
  readonly attest: boolean
  /**
   * `--without-gate`: close with no gate review standing, recorded as
   * `GateWaived` with the note (dogfood-23 owner ruling 7); false when
   * absent.
   */
  readonly withoutGate?: boolean
}

/** What `close --finished` reads under the lock: the log and its fold. */
interface ClosingReads {
  readonly read: LogRead
  readonly fold: SessionFold
}

/**
 * `reject [--note]`: with a usable attempt awaiting its handoff, appends
 * `HandoffRejected` naming that attempt. Returns the `HandoffRejected`.
 */
export const reject = (context: SessionContext, options: RejectOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const { state } = foldSession(read.events)
      yield* requireAllowed(
        new Reject(),
        state,
        ownerChecks(false, Arr.empty()),
      )
      const awaited = yield* Effect.fromOption(awaitedHandoff(state))
      const rejected = new HandoffRejected({
        sessionId: awaited.session.opened.sessionId,
        fromOpId: awaited.opId,
        note: options.note,
      })
      yield* capabilities.log.append(read.position, [rejected])
      return rejected
    }),
  )

/**
 * `session close --finished --attest [--without-gate] [--note]` (see the
 * module comment). Returns the `SessionClosed` with the changes logged
 * since the review, as it prints (`FinishedClose`).
 */
export const closeFinished = (
  context: SessionContext,
  options: FinishOptions,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      const waiver = yield* waiverNoteOf(options.note, withoutGateOf(options))
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const fold = foldSession(read.events)
      const closing = yield* closeAllowed(context, options, { read, fold })
      const { tree } = closing.snapshot
      const { batch, shown } = yield* finishedBatch(
        fold,
        closing.session,
        tree,
        {
          note: options.note,
          waiver,
          check: standingCheckOn(closing.facts, tree),
        },
      )
      yield* capabilities.log.append(read.position, batch)
      yield* removedRefs(context, closing.session)
      return shown
    }),
  )

/**
 * The close's rules, in the order of the module comment. Returns the open
 * session and the snapshot taken.
 */
const closeAllowed = (
  context: SessionContext,
  options: FinishOptions,
  reads: ClosingReads,
) =>
  Effect.gen(function* () {
    const { read, fold } = reads
    const command = finishedClose(options)
    const facts = checkFactsOf(context.settings, read.events, fold.state)
    const checks = { ...closeChecks(options), checkFacts: facts }
    yield* requireLogPhase(
      command,
      fold.state,
      presumedChecks(Clients.Claude, options.attest, facts),
    )
    yield* settledOver(context, read)
    yield* requireAllowed(command, fold.state, checks)
    const session = yield* Effect.fromOption(openSessionOf(fold.state))
    const head = yield* headRead(context, session)
    // A refused close leaves waivers as they are (owner ruling, dogfood-3a
    // round 1).
    yield* requireAllowed(command, fold.state, { ...checks, head })
    const snapshot = yield* takeSnapshot(context, session)
    yield* requireAllowed(command, fold.state, {
      ...checks,
      head,
      snapshot: new SnapshotObserved({ check: snapshot }),
    })
    return { session, snapshot, facts }
  })

/** The settle step over the log as the close read it. */
const settledOver = (context: SessionContext, read: LogRead) =>
  applySettle(
    context.capabilities.ledger,
    read.events,
    context.settings.project,
  )

/** The rules' command: a finished close, with or without the gate. */
const finishedClose = (options: FinishOptions) =>
  new SessionClose({
    how: CloseKinds.Finished,
    withoutGate: withoutGateOf(options),
  })

/** Whether the owner gave `--without-gate`. */
const withoutGateOf = (options: FinishOptions): boolean =>
  options.withoutGate === true

/** The checks of `close --finished`: `--attest`, the snapshot awaited. */
const closeChecks = (options: FinishOptions) => ({
  ...ownerChecks(false, Arr.empty()),
  attested: options.attest,
})

/** The session's worktree HEAD, read through the pinned runner. */
const headRead = (context: SessionContext, session: OpenSession) =>
  Effect.map(
    context.capabilities.handoffGit(session.opened.worktree).readHead(),
    Option.some,
  )

/**
 * After the close's batch, deletes every ref under
 * `refs/tarlatan/<sessionId>/`, kept and orphan (dogfood-8 owner ruling
 * 5). The close stands once its batch is committed; refs still there fail
 * the command with `KeptRefsRemain`, which the CLI prints on stderr with
 * exit 1, and status lists them under the closed session. A listing that
 * is only incomplete fails nothing (review 3 F3): in a repository whose
 * ref storage is not files, such as `reftable`, a dangling symbolic ref
 * of the session may remain, and status reports the listing as
 * incomplete (`KeptRefsIncomplete`) with the reason.
 */
const removedRefs = (context: SessionContext, session: OpenSession) =>
  Effect.flatMap(
    context.capabilities
      .keeper(session.opened.worktree)
      .removeSessionRefs(session.opened.sessionId),
    (remaining) =>
      Arr.isReadonlyArrayNonEmpty(remaining)
        ? Effect.fail(new KeptRefsRemain({ refs: remaining }))
        : Effect.void,
  )
