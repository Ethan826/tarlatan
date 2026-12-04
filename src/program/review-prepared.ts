// A review's preparation: the brief, the round and batch I's consent events
// from recorded inputs and the snapshot; apart from the plan because it
// is the one step that reads the brief's inputs.
import { Effect, Option } from "effect"
import {
  HandoffApproved,
  ReviewChecked,
  SnapshotTaken,
} from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import { Attestations } from "../domain/session.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import { awaitsReReview } from "../features/session-phases.ts"
import { reviewBrief, snapshotCoverage } from "../format/brief.ts"
import { decodeNameStatus } from "../format/name-status.ts"
import { entryPresent } from "../runtime/launch-entry-identity.ts"
import {
  type PrepareInput,
  type Prepared,
  nothingAdmitted,
} from "./launch-plan.ts"
import { awaitedHandoff, handoffTextOf, lastEdit } from "./handoff-facts.ts"
import { recordedTask } from "./implement.ts"
import type { SessionContext } from "./session-context.ts"
import { ChangedPathsUnread } from "./session-errors.ts"
import { keptLaunchPath } from "./test-launch.ts"

/** The exit code of a git command that succeeded. */
const successExit = 0

/**
 * The brief, round and batch I's consent events, from recorded inputs and
 * the snapshot. The brief's last handoff is the last implementer's or
 * corrector's, which after an edit is the attempt awaiting review, and
 * after an overrule is the edit the earlier review saw, never a
 * reviewer's message. The round stays the session's corrections.
 */
export const prepared = (context: SessionContext, input: PrepareInput) =>
  Effect.gen(function* () {
    const { session } = input
    const tree = yield* snapshotTree(input)
    const awaited = yield* Effect.fromOption(awaitedHandoff(input.state))
    const edit = yield* Effect.fromOption(lastEdit(session, input.line))
    const brief = yield* briefOf(context, session, tree, edit.intent.opId)
    const consent = yield* consentEvents(input, awaited.opId, tree)
    return preparedOf(brief, session.corrections, consent)
  })

/** The review's preparation; nothing follows its admission. */
const preparedOf = (
  brief: string,
  round: number,
  consent: ReadonlyArray<ProjectEvent>,
): Prepared<never> => ({
  brief,
  round,
  consent,
  admitted: nothingAdmitted,
})

/** The tree of the fresh snapshot, or no such element when none was taken. */
const snapshotTree = (input: PrepareInput) =>
  Effect.map(Effect.fromOption(input.snapshot), (snapshot) => snapshot.tree)

/**
 * The review's brief from the recorded task, the session's rulings, the tree,
 * the changed paths and the handoff of the edit `editOpId` (the brief's
 * inputs, see {@link prepared}).
 */
const briefOf = (
  context: SessionContext,
  session: OpenSession,
  tree: Revision,
  editOpId: OpId,
) =>
  Effect.gen(function* () {
    return reviewBrief({
      task: yield* recordedTask(context, session),
      rulings: session.rulings,
      tree,
      baseRevision: session.opened.baseRevision,
      changedPaths: yield* changedPaths(context, session, tree),
      lastHandoff: yield* handoffTextOf(context, session, editOpId),
      coverage: snapshotCoverage,
      testClaims: yield* couldRunTests(context, session, editOpId),
    })
  })

/**
 * Batch I's consent events: the snapshot taken for the awaited attempt
 * `awaitedOpId`, the re-review check, and the handoff approval to the
 * reviewer.
 */
const consentEvents = (
  input: PrepareInput,
  awaitedOpId: OpId,
  tree: Revision,
) =>
  Effect.gen(function* () {
    const { sessionId } = input.session.opened
    return [
      new SnapshotTaken({ sessionId, forOpId: awaitedOpId, tree }),
      ...(yield* reReviewCheck(input.session, input.state, awaitedOpId, tree)),
      new HandoffApproved({
        sessionId,
        fromOpId: awaitedOpId,
        toRole: Roles.Reviewer,
        tree,
        findingsSha256: Option.none(),
        attests: Attestations.QuiescenceAndInspection,
      }),
    ]
  })

/**
 * Batch I's `ReviewChecked` when the review runs again after an
 * overrule: the reviewed tree against the fresh snapshot `tree`, as
 * `correct` and `close --finished` append it. None after an edit.
 */
const reReviewCheck = (
  session: OpenSession,
  state: SessionState,
  reviewOpId: OpId,
  tree: Revision,
) =>
  awaitsReReview(state)
    ? Effect.map(
        Effect.fromOption(session.reviewedTree),
        (reviewedTree): ReadonlyArray<ProjectEvent> => [
          new ReviewChecked({
            sessionId: session.opened.sessionId,
            reviewOpId,
            reviewedTree,
            currentTree: tree,
          }),
        ],
      )
    : Effect.succeed<ReadonlyArray<ProjectEvent>>([])

/**
 * Whether the reviewed attempt `opId` could run tests: its kept launch
 * file is in the state directory (dogfood-11 ruling 10). The current
 * configuration does not decide it, since test commands sit outside the
 * binding and may have changed since the attempt. Only the entry's
 * presence is read, never its contents, so a record that cannot be read,
 * or a FIFO in its place, neither stops the review nor blocks it while
 * the project lock is held (correction 2, finding F4).
 */
const couldRunTests = (
  context: SessionContext,
  session: OpenSession,
  opId: OpId,
) =>
  entryPresent(
    keptLaunchPath(context.settings.stateDir, session.opened.sessionId, opId),
  )

/** The paths that differ between the base revision and `tree`, decoded. */
const changedPaths = (
  context: SessionContext,
  session: OpenSession,
  tree: Revision,
) =>
  Effect.gen(function* () {
    const git = context.capabilities.handoffGit(session.opened.worktree)
    const output = yield* git.changedPaths(session.opened.baseRevision, tree)
    if (output.exitCode !== successExit)
      return yield* new ChangedPathsUnread({ reason: output.stderr })
    return yield* Effect.mapError(
      Effect.fromResult(decodeNameStatus(output.stdout)),
      (issue) => new ChangedPathsUnread({ reason: issue.reason }),
    )
  })
