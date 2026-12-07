// Steps 5 to 7 of the write protocol (plan "Write protocol"): start the
// client with its fixed profile in the supervisor worktree and the
// environment the plan builds from the parent's (minus every `GIT_*`
// variable, decision P2; the reviewer's own, dogfood-9), append
// batch L, show and keep its output, publish the raw file and the handoff
// file once the leader exits, publish what the plan derives from the
// handoff (a review's findings draft), sample the clock for
// `Finished.endedAt`, take a fresh snapshot and keep it as the end tree
// (dogfood-8), run the plan's step after the exit (a review's rollout
// record, dogfood-9; the clock and the end tree are taken first, so a slow
// walk or copy never moves the recorded end or the ledger's charge, and a
// worktree edit made while it runs never reaches the end tree, finding
// D9-REVIEW-18), classify the outcome in Features, judge a clean implement
// or correct by the paths it changed (attempt-end.ts; Codex editing D2),
// read the step's cost
// back from the published raw file (dogfood-20), and append batch F,
// `Finished` with its `ReportRecorded` and `StepCostRecorded`,
// then the plan's `finishedExtras` (a usable review's
// `FindingsRecorded`), then the events of the step after the exit (a
// review's `ReviewRolloutRecorded` or `ReviewRolloutMissing`), then
// `SnapshotKept(KeptAtEnd)` when the end tree was kept, in one batch. The
// raw output streams into `<raw>.streaming`; the published raw file is a
// copy made atomically once the leader is done. The handoff's text is
// strict UTF-8 (review finding R04): a handoff that is not UTF-8 is
// published as it is, nothing is derived from it, and the plan decodes
// it as none.
import { Array as Arr, Clock, Effect, Option, Stream } from "effect"
import { type Intended, Launched, type LogPosition } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import type { SnapshotKept } from "../domain/retry-events.ts"
import type { Role } from "../domain/roles.ts"
import type { ClientExit, StdoutLine } from "../domain/process.ts"
import type { OpenSession } from "../domain/session-state.ts"
import type { Sha256 } from "../domain/session.ts"
import { classifyAttempt } from "../features/step-outcome.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import type { ExitInput, LaunchPlan } from "./launch-plan.ts"
import { type Attempt, batchF } from "./attempt-batch-f.ts"
import { checkedOutcome, keptEnd } from "./attempt-end.ts"
import { type AttemptFiles, attemptFiles } from "./attempt-files.ts"
import { shown } from "./client-output.ts"
import type { SessionContext } from "./session-context.ts"
import { recordedCost } from "./step-cost.ts"

/** What steps 5 to 7 run with, from the earlier steps. */
export interface LaunchState {
  readonly session: OpenSession
  readonly intent: Intended
  /**
   * The brief as text, decoded from the bytes `BriefRecorded` names, so the
   * argv carries exactly them.
   */
  readonly brief: string
  /** The start tree, kept in batch I, which the protected-path check reads. */
  readonly startTree: Revision
  /** The log position after batch I. */
  readonly position: LogPosition
  /**
   * What the post-admission step adds to the client's environment over the
   * plan's (a Codex editor's temporary directory variables; D6).
   */
  readonly launchEnvironment: Readonly<Record<string, string>>
}

/** What publishing the raw and handoff files leaves for batch F. */
interface Published {
  readonly rawSha256: Sha256
  readonly handoffSha256: Sha256
  readonly handoffText: Option.Option<string>
}

/** What closing the attempt needs from the earlier steps. */
interface Closing {
  readonly files: AttemptFiles
  readonly lines: ReadonlyArray<StdoutLine>
  readonly exit: ClientExit
  readonly position: LogPosition
  readonly published: Published
}

/** What the client run leaves: its position, shown lines and exit. */
interface ClientRun {
  readonly position: LogPosition
  readonly lines: ReadonlyArray<StdoutLine>
  readonly exit: ClientExit
}

/**
 * Steps 5 to 7; once batch F is written, returns the classified outcome,
 * the cost its `StepCostRecorded` reports (dogfood-20 owner ruling 5) and
 * the published raw and handoff files, the paths its `ReportRecorded`
 * names (dogfood-19 owner ruling 4).
 */
export const runClient = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  state: LaunchState,
) =>
  Effect.gen(function* () {
    const files = attemptFiles(
      context.settings.stateDir,
      state.session,
      state.intent.opId,
    )
    const run = yield* launchAndShow(context, plan, state, files)
    const published = yield* publishAttempt(context, plan, state, files, run)
    const finished = yield* finishAttempt(context, plan, state, {
      files,
      lines: run.lines,
      exit: run.exit,
      position: run.position,
      published,
    })
    return { ...finished, rawPath: files.raw, handoffPath: files.handoff }
  })

/** Steps 5 and 6: start the client, append batch L, show lines to the exit. */
const launchAndShow = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  state: LaunchState,
  files: AttemptFiles,
) =>
  Effect.gen(function* () {
    const { capabilities } = context
    const running = yield* capabilities.startClient({
      argv: plan.argv(state.brief, files, state.session),
      cwd: state.session.opened.worktree.path,
      env: {
        ...plan.environment(capabilities.parentEnvironment),
        ...state.launchEnvironment,
      },
      rawPath: files.streaming,
    })
    const launched = new Launched({
      opId: state.intent.opId,
      pgid: running.pgid,
      leaderStartedAt: running.leaderStartedAt,
    })
    const position = yield* capabilities.log.append(state.position, [launched])
    const showLine = (line: StdoutLine) => capabilities.show(shown(line))
    const lines = Arr.fromIterable(
      yield* Stream.runCollect(Stream.tap(running.lines, showLine)),
    )
    const exit = yield* running.exit
    return { position, lines, exit } satisfies ClientRun
  })

/**
 * Publishes the raw file and the handoff file once the leader exits, then
 * the plan's derivation from a UTF-8 handoff.
 */
const publishAttempt = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  state: LaunchState,
  files: AttemptFiles,
  run: ClientRun,
) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
    const rawSha256 = yield* stateFiles.publish(
      files.raw,
      yield* stateFiles.read(files.streaming),
    )
    const handoff = yield* plan.handoff(files, run.lines)
    const handoffSha256 = yield* stateFiles.publish(files.handoff, handoff)
    const handoffText = strictUtf8(handoff)
    yield* Option.match(handoffText, {
      onNone: () => Effect.void,
      onSome: (text) =>
        plan.afterHandoff(state.session, state.intent.opId, text),
    })
    return { rawSha256, handoffSha256, handoffText } satisfies Published
  })

/** Step 7: the clock, the end tree, the step after the exit, batch F. */
const finishAttempt = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  state: LaunchState,
  closing: Closing,
) =>
  Effect.gen(function* () {
    const endedAt = yield* Clock.currentTimeMillis
    const endKept = yield* keptEnd(context, state.session, state.intent.opId)
    const afterExit = yield* plan.afterExit(exitInputOf(state, closing))
    const decoded = plan.decode(closing.lines, closing.published.handoffText)
    const verdict = classifyAttempt(plan.role, closing.exit, decoded)
    const checked = yield* judged(context, plan.role, state, endKept, verdict)
    const cost = yield* stepCost(context, state.intent, closing.files)
    const events = batchF(plan, closedAttempt(state, closing), {
      outcome: checked.outcome,
      decoded,
      endedAt,
      cost,
      deleted: checked.deleted,
      tail: [...afterExit, ...Option.toArray(endKept)],
    })
    yield* context.capabilities.log.append(closing.position, events)
    return { outcome: checked.outcome, cost: cost.reported }
  })

/**
 * The outcome batch F records: the client's `verdict`, judged by the
 * protected-path check between the start tree and `end` (attempt-end.ts).
 */
const judged = (
  context: SessionContext,
  role: Role,
  state: LaunchState,
  end: Option.Option<SnapshotKept>,
  verdict: StepOutcome,
) =>
  checkedOutcome(context, role, {
    session: state.session,
    opId: state.intent.opId,
    start: state.startTree,
    end,
    outcome: verdict,
  })

/** What the plan's step after the exit reads of the attempt. */
const exitInputOf = (state: LaunchState, closing: Closing): ExitInput => ({
  session: state.session,
  opId: state.intent.opId,
  files: closing.files,
  lines: closing.lines,
})

/** The attempt's cost, read back from its published raw file (ruling 3). */
const stepCost = (
  context: SessionContext,
  intent: Intended,
  files: AttemptFiles,
) =>
  recordedCost(context.capabilities.stateFiles, {
    opId: intent.opId,
    client: intent.client,
    rawPath: files.raw,
  })

/** What batch F reads of the attempt that `closing` closes. */
const closedAttempt = (state: LaunchState, closing: Closing): Attempt => ({
  session: state.session,
  opId: state.intent.opId,
  files: closing.files,
  digests: closing.published,
})
