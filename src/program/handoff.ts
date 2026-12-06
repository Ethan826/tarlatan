// The owner's handoff commands that launch nothing (plan "Slice A2",
// "Close rules"): `reject [--note]` and `session close --finished
// --attest`. Each takes the lock, reads the log, asks the command rules
// and appends one batch. `reject` needs only a usable attempt awaiting
// its handoff and appends [`HandoffRejected`]; afterwards only `ruling
// add`, `rounds grant` and `close --abandoned` remain. `close --finished`
// first judges what the log alone refuses (a held restore, the state, a
// current tree never kept as `CurrentTreeUnknown`, and `--attest`; dogfood-22
// owner ruling 6), before any observation. It then runs the settle step and
// checks its rules with the snapshot awaited, under which no snapshot rule
// judges, and only then reads the worktree's HEAD with `git rev-parse HEAD`
// alone, with no identity or attribute check, through the runner pinned to
// the session's recorded identity. A HEAD that moved from the session's base
// is refused (`HeadMoved`, owner ruling of 2026-11-23) before anything is
// staged; a read that fails keeps its own failure. Then it runs the attribute
// check again and takes the snapshot, so a close refused for its attestation,
// its state or its HEAD stages nothing. The observed snapshot must equal the
// reviewed tree (else `TreeChanged`) and the session's current tree (else
// `Drift`); with both equal it appends [`ReviewChecked`, `SessionClosed`] and
// a `WaiverExpired` for every armed waiver, and a refusal appends nothing.
// After its batch it deletes the session's kept refs (dogfood-8); a ref left
// fails the command with `KeptRefsRemain`, though the close stands. In a
// repository whose ref storage is not files, a dangling symbolic ref may
// remain unreported, and status reports the listing as incomplete (review 3
// F3).
import { Array as Arr, Effect, Option } from "effect"
import {
  HandoffRejected,
  ReviewChecked,
  SessionClosed,
} from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import { KeptRefsRemain } from "../domain/kept-ref-errors.ts"
import {
  Attestations,
  CloseKinds,
  Reject,
  SessionClose,
} from "../domain/session.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import { Clients } from "../domain/clients.ts"
import { SnapshotObserved } from "../features/command-checks.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { applySettle } from "./admission.ts"
import {
  type LogRead,
  ownerChecks,
  presumedChecks,
  readLog,
  requireAllowed,
  requireLogPhase,
} from "./command-start.ts"
import { awaitedHandoff, takeSnapshot } from "./handoff-facts.ts"
import type { SessionContext } from "./session-context.ts"
import { waiverExpiries } from "./session.ts"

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
      yield* requireAllowed(new Reject(), state, ownerChecks(false, []))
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
 * `session close --finished --attest [--note]` (see the module comment).
 * Returns the `SessionClosed`.
 */
export const closeFinished = (
  context: SessionContext,
  options: FinishOptions,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      const fold = foldSession(read.events)
      const closing = yield* closeAllowed(context, options, { read, fold })
      const { batch, closed } = yield* finishedBatch(
        fold,
        closing.session,
        closing.snapshot.tree,
        options.note,
      )
      yield* capabilities.log.append(read.position, batch)
      yield* removedRefs(context, closing.session)
      return closed
    }),
  )

/**
 * The close's rules, in order: what the log alone refuses (the hold, a
 * current tree never kept; dogfood-22 owner ruling 6), the settle step,
 * the rules with the snapshot awaited, then with HEAD read through the
 * pinned runner, then with the real snapshot, which must equal both the
 * reviewed tree and the current tree. Returns the open session and the
 * snapshot taken.
 */
const closeAllowed = (
  context: SessionContext,
  options: FinishOptions,
  reads: ClosingReads,
) =>
  Effect.gen(function* () {
    const { read, fold } = reads
    const command = new SessionClose({ how: CloseKinds.Finished })
    const checks = closeChecks(options)
    const presumed = presumedChecks(Clients.Claude, options.attest)
    yield* requireLogPhase(command, fold.state, presumed)
    yield* applySettle(
      context.capabilities.ledger,
      read.events,
      context.settings.project,
    )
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
    return { session, snapshot }
  })

/** The checks of `close --finished`: `--attest`, the snapshot awaited. */
const closeChecks = (options: FinishOptions) => ({
  ...ownerChecks(false, []),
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

/**
 * The close's batch: `ReviewChecked`, `SessionClosed` and the waivers'
 * expiries.
 */
const finishedBatch = (
  fold: SessionFold,
  session: OpenSession,
  currentTree: Revision,
  note: string,
) =>
  Effect.gen(function* () {
    const review = yield* Effect.fromOption(awaitedHandoff(fold.state))
    const { sessionId } = session.opened
    const checked = new ReviewChecked({
      sessionId,
      reviewOpId: review.opId,
      reviewedTree: yield* Effect.fromOption(session.reviewedTree),
      currentTree,
    })
    const closed = new SessionClosed({
      sessionId,
      how: CloseKinds.Finished,
      note,
      attests: Option.some(Attestations.QuiescenceAndInspection),
    })
    return { batch: [checked, closed, ...waiverExpiries(fold)], closed }
  })
