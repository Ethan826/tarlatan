// The launch protocol of `implement`, `review` and `correct` (plan "Write
// protocol", steps 1 to 8). Every log write is one atomic batch through
// `ProjectLog.append`, at the position this command last wrote or read,
// and files are published before the record that names them:
//
// 1. Take the lock, read the log, fold, build the plan from that fold (its
//    client from the session's recorded policy; dogfood-24 ruling 13), refuse
//    what the log alone refuses (a held restore, a current tree never kept, the
//    launches' departures, a review's check gate; dogfood-8b F1, dogfood-22
//    ruling 6, dogfood-23 ruling 21, dogfood-24 ruling 7, dogfood-27 ruling
//    2), settle, observe the plan's facts from the
//    fold and the log (a scoped review verifies its findings copy, which its
//    brief then takes without reading it again; dogfood-23 ruling 18), and
//    check every prerequisite with the snapshot awaited. A refusal or failure
//    here stops the command before git stages anything.
// 2. Only then the plan's snapshot step: the attribute-source check
//    again and the snapshot (every launch). The prerequisites are
//    checked again with the real snapshot, drift included.
// 3. Admission and the waiver step (attempt-admission.ts): batches Q, W.
//    Then the plan's post-admission step (dogfood-11 ruling 3): the
//    temporary directory of a launch with test commands, a Codex editor's
//    or a Codex review's, the launch files and the profile, which names
//    the directory; every check that can refuse before admission ran
//    then. The directory's release is a finalizer of the command's scope
//    (launch-scratch.ts; dogfood-33 ruling 2).
// 4. The brief's exact bytes are published (review item B14), then the
//    start tree is kept by ref (snapshot-keeper.ts; dogfood-8): the
//    step-2 snapshot. Then one UTC process listing for the launcher record
//    (dogfood-21). Batch I: a review's `ClientChosen` on a departure, the
//    consent events, `Intended`, a review's `ReviewScoped` (dogfood-23
//    rulings 5 and 17), `LauncherRecorded`, the `BriefRecorded`, then
//    `SnapshotKept(KeptAtStart)` and a `WaiverExpired` for every other
//    armed waiver. A `PositionMoved` cancels the grant as a lost race. A
//    refused attempt expires every armed waiver (waiver-expiry.ts) but on
//    `Drift`, a departure refusal or `CheckRequired`, which keep it
//    (dogfood-23 ruling 21; dogfood-27 ruling 2).
// 5-7. Start the client, batch L, publish the files, keep the end tree
//    when its snapshot succeeds, batch F (attempt-run.ts).
// 8. Settle again, so the grant is charged at its estimate. The temporary
//    directory, if any, is released when the scope closes, however the
//    command ended: removed when the client never started or has exited,
//    otherwise left and named on stderr; a failed removal is a warning,
//    never a failure (dogfood-11 ruling 8; dogfood-33 ruling 2).
//
// A failure at any point stops the command and records nothing more, so
// the state left matches the plan's crash table; nothing is replayed.
// A2 adds `review` and `correct` by supplying a `LaunchPlan`: its facts
// for the rules, its consent events, its brief, its handoff and decoding.
import { Effect, Option } from "effect"
import type { Hold } from "../domain/holds.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import {
  type CommandChecks,
  type SnapshotCheck,
  SnapshotObserved,
} from "../features/command-checks.ts"
import { lineOf } from "../features/session-line.ts"
import { type SessionLine } from "../features/session-line-model.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { applySettle } from "./admission.ts"
import { admitStep } from "./attempt-admission.ts"
import { recordIntent } from "./attempt-intent.ts"
import { runClient } from "./attempt-run.ts"
import {
  type LogRead,
  readLog,
  requireAllowed,
  requireLogPhase,
} from "./command-start.ts"
import {
  firstChecks,
  type LaunchReads,
  logPhaseChecks,
} from "./attempt-checks.ts"
import type { LaunchPlan, Prepared } from "./launch-plan.ts"
import type { SessionContext } from "./session-context.ts"
import { expiringOnRefusal } from "./waiver-expiry.ts"
import { type AttemptStop } from "./attempt-stops.ts"
import { type ClientWatch, clientWatch } from "./client-watch.ts"
import { AttemptRecorded } from "./attempt-recorded.ts"

/** A launch's result; see attempt-recorded.ts. */
export { AttemptRecorded } from "./attempt-recorded.ts"

/** What steps 1 and 2 leave for the rest of the launch. */
interface Begun {
  readonly read: LogRead
  readonly fold: SessionFold
  readonly line: SessionLine
  readonly holds: ReadonlyArray<Hold>
  readonly allowedNow: Effect.Success<ReturnType<typeof requireAllowed>>
  readonly session: OpenSession
  readonly snapshot: SnapshotCheck
  readonly stoppedReview: CommandChecks["stoppedReview"]
}

/**
 * Runs `plan`'s launch protocol (see the module comment) under the
 * project lock, and returns the attempt's outcome. Fails with
 * `CommandRefused`, `QuotaHeld`, `WaiverRefused` or `LostRace` as the
 * protocol says, and with any capability's failure, after which nothing
 * more is written beyond the expiries of a refusal. The plan's failures
 * must be among the `AttemptStop` failures, each classified for the
 * one-attempt waiver rule (waiver-expiry.ts).
 */
export const runAttempt = <E extends AttemptStop>(
  context: SessionContext,
  plan: LaunchPlan<E>,
) => runAttemptFor(context, () => plan)

/**
 * {@link runAttempt} for the plan `planOf` builds from the fold the
 * protocol reads under the project lock, the fold admission uses too, so a
 * launch's scheduled and chosen client come from the log as the lock
 * holds it and from no second, unlocked read (dogfood-24 owner ruling 13).
 */
export const runAttemptFor = <E extends AttemptStop>(
  context: SessionContext,
  planOf: (fold: SessionFold) => LaunchPlan<E>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* context.capabilities.lock
      return yield* expiringOnRefusal(context, launched(context, planOf))
    }),
  )

/**
 * The protocol under the lock, from reading the log to the settle step
 * after batch F, with the plan built from the fold it read.
 */
const launched = <E>(
  context: SessionContext,
  planOf: (fold: SessionFold) => LaunchPlan<E>,
) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const fold = foldSession(read.events)
    const plan = planOf(fold)
    const begun = yield* beginLaunch(context, plan, { read, fold })
    const prepared = yield* plan.prepare({
      session: begun.session,
      state: begun.fold.state,
      line: begun.line,
      snapshot: Option.some(begun.snapshot),
      events: read.events,
      stoppedReview: begun.stoppedReview,
    })
    return yield* admittedLaunch(context, plan, begun, prepared)
  })

/** Steps 3 to 8 for a launch the plan has prepared. */
const admittedLaunch = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  begun: Begun,
  prepared: Prepared<E>,
) =>
  Effect.gen(function* () {
    const grant = yield* admitStep(context, plan, {
      ...begun,
      waiverStep: begun.allowedNow.waiverStep,
    })
    const watch = yield* clientWatch
    const admitted = yield* prepared.admitted(grant.opId, watch)
    const state = yield* recordIntent(context, plan, {
      ...begun,
      prepared,
      grant,
      admitted,
    })
    const ran = yield* runClient(watchedContext(context, watch), plan, state)
    yield* settleNow(context)
    return new AttemptRecorded({
      opId: state.intent.opId,
      grantId: state.intent.grantId,
      ...ran,
    })
  })

/**
 * Steps 1 and 2 with the log read and folded: the plan's one read before
 * the log phase (`correct`'s stopped review; F3 of review
 * mxgu14uj-is0agc), refuse a held session from the log alone, settle, then
 * check the prerequisites and take the plan's snapshot.
 */
const beginLaunch = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  { read, fold }: { readonly read: LogRead; readonly fold: SessionFold },
) =>
  Effect.gen(function* () {
    const { capabilities, settings } = context
    const stopped = yield* plan.readBefore(fold.state)
    const presumed = logPhaseChecks(settings, plan, { read, fold, stopped })
    yield* requireLogPhase(plan.command, fold.state, presumed)
    yield* applySettle(capabilities.ledger, read.events, settings.project)
    const checked = yield* checkedLaunch(context, plan, { read, fold, stopped })
    const line = yield* Effect.fromOption(lineOf(read.events))
    return { read, fold, line, ...checked }
  })

/**
 * Steps 1 and 2: the prerequisites with the snapshot awaited, then the
 * plan's snapshot step, then the prerequisites again with the snapshot
 * observed (dogfood-22 owner ruling 6). Nothing is staged unless the
 * first check passes.
 */
const checkedLaunch = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  reads: LaunchReads,
) =>
  Effect.gen(function* () {
    const { fold } = reads
    const { checks, holds } = yield* firstChecks(context, plan, reads)
    yield* requireAllowed(plan.command, fold.state, checks)
    const session = yield* Effect.fromOption(openSessionOf(fold.state))
    const snapshot = yield* plan.snapshot(session)
    const allowedNow = yield* requireAllowed(plan.command, fold.state, {
      ...checks,
      snapshot: new SnapshotObserved({ check: snapshot }),
    })
    const { stoppedReview } = checks
    return { allowedNow, holds, session, snapshot, stoppedReview }
  })

/** `context` with its client starter kept by `watch` (client-watch.ts). */
const watchedContext = (
  context: SessionContext,
  watch: ClientWatch,
): SessionContext => ({
  ...context,
  capabilities: {
    ...context.capabilities,
    startClient: watch.watched(context.capabilities.startClient),
  },
})

/** Step 8: settles against the log as it is now. */
const settleNow = (context: SessionContext) =>
  Effect.flatMap(readLog(context.capabilities.log), (read) =>
    applySettle(
      context.capabilities.ledger,
      read.events,
      context.settings.project,
    ),
  )
