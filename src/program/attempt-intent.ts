// Batch I of the write protocol (step 4): the brief's bytes, the start
// tree, the `Intended` event and the launcher record (dogfood-21), written
// together before the client runs.
import { Effect, Option } from "effect"
import { BriefRecorded, Intended } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { OpId } from "../domain/ids.ts"
import { KeptAtStart } from "../domain/kept-points.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import type { SnapshotCheck } from "../features/command-checks.ts"
import { cancelLostRace } from "./admission.ts"
import { launcherRecord } from "./launcher-record.ts"
import type { Grant } from "./attempt-admission.ts"
import { attemptFiles } from "./attempt-files.ts"
import type { LaunchState } from "./attempt-run.ts"
import { strictText, utf8Bytes } from "./client-output.ts"
import type { LaunchPlan, Prepared } from "./launch-plan.ts"
import type { SessionContext } from "./session-context.ts"
import { LostRace } from "./session-errors.ts"
import { expiriesBeside } from "./waiver-expiry.ts"

/**
 * What batch I records beside the grant: the session, the plan's prepared
 * launch and the snapshot.
 */
export interface IntentInput<E> {
  readonly session: OpenSession
  readonly fold: SessionFold
  readonly snapshot: Option.Option<SnapshotCheck>
  readonly prepared: Prepared<E>
  readonly grant: Grant
}

/**
 * Step 4: publishes the brief, keeps the start tree, takes the one UTC
 * listing of the launcher record and appends batch I (the plan's consent
 * events, `Intended`, `LauncherRecorded` (dogfood-21 owner ruling 4),
 * `BriefRecorded`, `SnapshotKept(KeptAtStart)`, then a `WaiverExpired` for
 * every other armed waiver). Once batch I is appended, and only then, the
 * operation is
 * announced (`announce`, dogfood-19 owner ruling 3): a launch refused
 * before, or whose batch I failed, announces nothing. Returns what steps 5
 * to 7 run with.
 */
export const recordIntent = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  input: IntentInput<E>,
) =>
  Effect.gen(function* () {
    const intent = intentOf(plan, input.session, input.prepared, input.grant)
    const published = yield* briefAndStart(context, input)
    const expiries = expiriesBeside(
      input.fold.armedWaivers,
      input.grant.waiverId,
    )
    const launcher = yield* launcherRecord(context.capabilities, intent.opId)
    const position = yield* appendIntent(context, input.grant, [
      ...input.prepared.consent,
      intent,
      launcher,
      published.recorded,
      published.startKept,
      ...expiries,
    ])
    yield* context.capabilities.announce(intent.opId)
    return {
      session: input.session,
      intent,
      brief: published.text,
      position,
    } satisfies LaunchState
  })

/**
 * The attempt's `Intended`: the session's tranche and base, the grant and any
 * waiver.
 */
const intentOf = <E>(
  plan: LaunchPlan<E>,
  session: OpenSession,
  prepared: Prepared<E>,
  grant: Grant,
) =>
  new Intended({
    opId: grant.opId,
    tranche: session.opened.tranche,
    step: { role: plan.role, round: prepared.round },
    baseRevision: session.opened.baseRevision,
    grantId: grant.grantId,
    client: plan.provider,
    waiverId: grant.waiverId,
  })

/**
 * Publishes the brief's exact bytes before batch I (review item B14) and
 * returns the `BriefRecorded` that names them, with the text decoded from
 * those bytes, which the argv carries. A failed publication stops the
 * command before batch I, leaving the grant an orphan for the next
 * settle step.
 */
const publishedBrief = (
  context: SessionContext,
  session: OpenSession,
  opId: OpId,
  brief: string,
) =>
  Effect.gen(function* () {
    const bytes = yield* utf8Bytes(brief)
    const briefPath = attemptFiles(
      context.settings.stateDir,
      session,
      opId,
    ).brief
    const briefSha256 = yield* context.capabilities.stateFiles.publish(
      briefPath,
      bytes,
    )
    const { sessionId } = session.opened
    return {
      recorded: new BriefRecorded({ sessionId, opId, briefPath, briefSha256 }),
      text: yield* strictText(briefPath, bytes),
    }
  })

/**
 * The attempt's start tree, kept on `refs/tarlatan/<sessionId>/<opId>/start`
 * after admission and before batch I (dogfood-8 owner ruling 3): for a
 * review or a correction, the step-2 snapshot, not a second one; for
 * `implement`, which took none, a new snapshot from the session's base
 * with its attribute checks, whose refusal is a typed error the command
 * returns. A refused snapshot or attribute check, or a failed ref write,
 * stops the command before batch I, leaving the grant an orphan for the
 * next settle step, as a failed brief publication does.
 */
const keptStart = (
  context: SessionContext,
  session: OpenSession,
  opId: OpId,
  snapshot: Option.Option<SnapshotCheck>,
) => {
  const keeper = context.capabilities.keeper(session.opened.worktree)
  const request = {
    sessionId: session.opened.sessionId,
    point: new KeptAtStart({ opId }),
    base: session.opened.baseRevision,
  }
  return Option.match(snapshot, {
    onNone: () => keeper.takeAndKeep(request),
    onSome: (taken) => keeper.keep(taken.tree, request),
  })
}

/** Appends batch I; a moved log cancels the grant as a lost race (step 4). */
const appendIntent = (
  context: SessionContext,
  grant: Grant,
  batch: ReadonlyArray<ProjectEvent>,
) =>
  Effect.catchTag(
    context.capabilities.log.append(grant.position, batch),
    "PositionMoved",
    () =>
      Effect.andThen(
        cancelLostRace(context.capabilities.ledger, grant.grantId),
        Effect.fail(new LostRace({ grantId: grant.grantId })),
      ),
  )

/** Publishes the brief, then keeps the start tree, both before batch I. */
const briefAndStart = <E>(context: SessionContext, input: IntentInput<E>) =>
  Effect.gen(function* () {
    const { recorded, text } = yield* publishedBrief(
      context,
      input.session,
      input.grant.opId,
      input.prepared.brief,
    )
    const startKept = yield* keptStart(
      context,
      input.session,
      input.grant.opId,
      input.snapshot,
    )
    return { recorded, text, startKept }
  })
