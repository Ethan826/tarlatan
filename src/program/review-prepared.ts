// A review's preparation: the brief, the round and batch I's events from
// recorded inputs and the snapshot; apart from the plan because it is the
// one step that reads the brief's inputs. Batch I's events around the
// intent are review-intent.ts's.
import { deletedPathsOf } from "../features/protected-paths.ts"
import { Effect, Option } from "effect"
import { HandoffApproved, SnapshotTaken } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { ReviewScopes } from "../domain/review-scope.ts"
import { Roles } from "../domain/roles.ts"
import { Attestations } from "../domain/session.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import { awaitsReReview, gateOwed } from "../features/session-phases.ts"
import { reviewCheckedOf } from "../features/session-changes.ts"
import { reviewBrief, snapshotCoverage } from "../format/brief.ts"
import { reviewChangesHeldOf } from "../features/changes-in-tree.ts"
import { keptSnapshotsIn } from "../features/kept-trees.ts"
import type { ReviewChanges } from "../format/brief-changes.ts"
import { briefWithin, loggedChangesShown } from "./change-patches.ts"
import type { SinceLast } from "../format/brief-since.ts"
import { entryPresent } from "../runtime/launch-entry-identity.ts"
import {
  type PrepareInput,
  type Prepared,
  nothingAdmitted,
} from "./launch-plan.ts"
import { awaitedHandoff, handoffTextOf, lastEdit } from "./handoff-facts.ts"
import { recordedTask } from "./implement.ts"
import { intentEventsOf, type ReviewIntent } from "./review-intent.ts"
import type { CheckedCopy } from "./review-since-copy.ts"
import { changedPathsBetween, sinceLastOf } from "./review-since.ts"
import type { SessionContext } from "./session-context.ts"
import { keptLaunchPath } from "./test-launch.ts"

/**
 * What the plan chose: the command and its choices, the brief's search,
 * and the findings copy the observe step verified (`since-last` after a
 * correction), which the brief takes as read.
 */
export interface ReviewLaunch extends ReviewIntent {
  readonly searchWithRg: boolean
  readonly checkedCopy: Option.Option<CheckedCopy>
}

/**
 * The brief, round and batch I's events, from recorded inputs and the
 * snapshot. The brief's last handoff is the last implementer's or
 * corrector's, which after an edit is the attempt awaiting review, and
 * after an overrule or a passing review is the edit the earlier review saw,
 * never a reviewer's message. The round stays the session's corrections.
 */
export const prepared = (
  context: SessionContext,
  input: PrepareInput,
  launch: ReviewLaunch,
) =>
  Effect.gen(function* () {
    const { session } = input
    const tree = yield* snapshotTree(input)
    const awaited = yield* Effect.fromOption(awaitedHandoff(input.state))
    const edit = yield* Effect.fromOption(lastEdit(session, input.line))
    const since = yield* scopedInput(context, input, launch, tree)
    const logged = yield* loggedChangesShown(session, input.events)
    const brief = yield* briefOf(context, session, tree, edit.intent.opId, {
      since,
      searchWithRg: launch.searchWithRg,
      deletedPaths: deletedPathsOf(input.events, edit.intent.opId),
      logged: withHeld(input, logged, edit.intent.opId, tree),
    })
    const consent = yield* consentEvents(input, awaited.opId, tree)
    return preparedOf(brief, session.corrections, consent, {
      intentEvents: intentEventsOf(session, launch),
    })
  })

/** The changes shown, each with whether the edit's start or `tree` holds it. */
const withHeld = (
  input: PrepareInput,
  logged: Effect.Success<ReturnType<typeof loggedChangesShown>>,
  editOpId: OpId,
  tree: Revision,
): ReviewChanges => ({
  ...logged,
  ...reviewChangesHeldOf(
    input.session,
    keptSnapshotsIn(input.events),
    editOpId,
    tree,
  ),
})

/** The review's preparation; nothing follows its admission. */
const preparedOf = (
  brief: string,
  round: number,
  consent: ReadonlyArray<ProjectEvent>,
  around: Pick<Prepared<never>, "intentEvents">,
): Prepared<never> => ({
  brief,
  round,
  consent,
  intentEvents: around.intentEvents,
  admitted: nothingAdmitted,
})

/**
 * The brief's options beyond its recorded inputs: the paths the reviewed
 * edit deleted (Codex editing, D3), and the changes logged since the last
 * review, or since the open for a first review, with their patches
 * (dogfood-25 owner ruling 5) and which of the review's trees holds each.
 */
interface BriefOptions {
  readonly since: Option.Option<SinceLast>
  readonly searchWithRg: boolean
  readonly deletedPaths: ReadonlyArray<string>
  readonly logged: ReviewChanges
}

/** The tree of the fresh snapshot, or no such element when none was taken. */
const snapshotTree = (input: PrepareInput) =>
  Effect.map(Effect.fromOption(input.snapshot), (snapshot) => snapshot.tree)

/** The scoped section's inputs for a `since-last` review; none for whole. */
const scopedInput = (
  context: SessionContext,
  input: PrepareInput,
  launch: ReviewLaunch,
  tree: Revision,
) =>
  launch.choice.chosen.scope === ReviewScopes.SinceLast
    ? Effect.map(
        sinceLastOf(context, input, tree, launch.checkedCopy),
        Option.some,
      )
    : Effect.succeed(Option.none<SinceLast>())

/**
 * The review's brief from the recorded task, the session's rulings, the tree,
 * the changed paths and the handoff of the edit `editOpId` (the brief's
 * inputs, see {@link prepared}), with the scoped section and the search rule
 * when `options` gives them, bounded to one argument's limit with the
 * largest patches as pointers as far as needed; `BriefTooLarge` when it
 * does not fit with every patch a pointer (finding F1 of review
 * mxdl9zjt-ac9eg2).
 */
const briefOf = (
  context: SessionContext,
  session: OpenSession,
  tree: Revision,
  editOpId: OpId,
  options: BriefOptions,
) =>
  Effect.gen(function* () {
    const base = session.opened.baseRevision
    const recorded = {
      task: yield* recordedTask(context, session),
      rulings: session.rulings,
      tree,
      baseRevision: base,
      changedPaths: yield* changedPathsBetween(context, session, base, tree),
      lastHandoff: yield* handoffTextOf(context, session, editOpId),
      coverage: snapshotCoverage,
      testClaims: yield* couldRunTests(context, session, editOpId),
      ...Option.match(options.since, {
        onNone: () => ({}),
        onSome: (sinceLast) => ({ sinceLast }),
      }),
      searchWithRg: options.searchWithRg,
      deletedPaths: options.deletedPaths,
    }
    return yield* briefWithin(options.logged, (loggedChanges) =>
      reviewBrief({ ...recorded, loggedChanges }),
    )
  })

/**
 * Batch I's consent events: the snapshot taken for the awaited attempt
 * `awaitedOpId`, the re-review check, and the handoff approval to the
 * reviewer, which after a passing review approves that review.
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
 * overrule: the reviewed tree against the fresh snapshot `tree`, with the
 * changes logged since the review when they differ (dogfood-25 owner
 * rulings 2 and 3), as `correct` and `close --finished` append it. None
 * after an edit, and none for the gate review owed after a passing review,
 * which is judged on the current tree (dogfood-23 owner ruling 6).
 */
const reReviewCheck = (
  session: OpenSession,
  state: SessionState,
  reviewOpId: OpId,
  tree: Revision,
) =>
  awaitsReReview(state) && !gateOwed(state)
    ? Effect.map(
        Effect.fromOption(session.reviewedTree),
        (reviewedTree): ReadonlyArray<ProjectEvent> => [
          reviewCheckedOf({
            sessionId: session.opened.sessionId,
            reviewOpId,
            reviewedTree,
            tree,
            postReviewChanges: session.postReviewChanges,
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
