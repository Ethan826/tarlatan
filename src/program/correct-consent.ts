// What a correction reads before its launch and the consent events of its
// batch I (correct.ts), apart so the corrector's plan stays within its
// length.
import { Effect, Option } from "effect"
import { HandoffApproved } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import { Attestations, type Sha256 } from "../domain/session.ts"
import type {
  AwaitingHandoff,
  OpenSession,
  SessionAttempt,
} from "../domain/session-state.ts"
import { changesInTreeOf } from "../features/changes-in-tree.ts"
import { answerableFindings } from "../features/findings-file-judged.ts"
import { reviewCheckedOf } from "../features/session-changes.ts"
import type {
  CorrectionChanges,
  LoggedChanges,
} from "../format/brief-changes.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { EarlierChange } from "../domain/earlier-changes.ts"
import { loggedChangesShown } from "./change-patches.ts"
import { earlierChangesCompared } from "./earlier-changes.ts"
import { type CorrectedReview, ownerFindings } from "./findings-file.ts"
import { awaitedHandoff, lastEdit } from "./handoff-facts.ts"
import type { PrepareInput } from "./launch-plan.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * What a correction reads before its launch is prepared: the snapshot's
 * tree, the awaited review and its reviewed tree, the owner's findings,
 * the last edit, and the changes logged since the review with their
 * patches (dogfood-25 owner ruling 5).
 */
export interface CorrectionInputs {
  readonly tree: Revision
  readonly review: AwaitingHandoff
  readonly reviewedTree: Revision
  readonly findings: {
    readonly text: string
    readonly sha256: Sha256
    /** The copy's publication, run once the brief is known to fit. */
    readonly publish: Effect.Effect<Sha256, StateFileFailed>
  }
  readonly edit: SessionAttempt
  readonly logged: CorrectionChanges
  /**
   * The changes logged before the review, each compared with the snapshot
   * `tree`, never the reviewed tree (dogfood-37 ruling 2).
   */
  readonly earlier: ReadonlyArray<EarlierChange>
}

/**
 * The snapshot's tree, the awaited review, its reviewed tree, the changes
 * logged since the review with their patches, read before the findings
 * file so a patch missing or changed stops the correction before anything
 * is published or batch I appended (dogfood-25 owner ruling 14), then the
 * changes logged before the review compared with the snapshot, whose
 * failed read stops it the same way (dogfood-37 ruling 3), the owner's
 * findings file at `findingsFile` (published), judged against the findings
 * the correction may answer (dogfood-40a), and the last edit, each refused
 * when missing.
 */
export const correctionInputs = (
  context: SessionContext,
  findingsFile: string,
  input: PrepareInput,
) =>
  Effect.gen(function* () {
    const { session } = input
    const tree = yield* Effect.map(
      Effect.fromOption(input.snapshot),
      (snapshot) => snapshot.tree,
    )
    const review = yield* Effect.fromOption(awaitedHandoff(input.state))
    const reviewedTree = yield* Effect.fromOption(session.reviewedTree)
    const logged = correctionChangesOf(
      session,
      tree,
      yield* loggedChangesShown(session, input.events),
    )
    const earlier = yield* earlierAgainst(context, input, tree)
    const findings = yield* ownerFindings(
      context,
      session,
      correctedReview(input, review),
      findingsFile,
    )
    const edit = yield* Effect.fromOption(lastEdit(session, input.line))
    return { tree, review, reviewedTree, findings, edit, logged, earlier }
  })

/**
 * The changes logged before the review, each compared with the snapshot
 * `tree` through the handoff git (dogfood-37 ruling 2).
 */
const earlierAgainst = (
  context: SessionContext,
  input: PrepareInput,
  tree: Revision,
) =>
  earlierChangesCompared(
    context.capabilities.handoffGit(input.session.opened.worktree),
    input.session,
    input.events,
    tree,
  )

/**
 * The awaited `review` as the findings file is judged against it: its op
 * id and the findings the correction may answer, a stopped review's from
 * the fact the rules judged (dogfood-40a ruling 1).
 */
const correctedReview = (
  input: PrepareInput,
  review: AwaitingHandoff,
): CorrectedReview => ({
  reviewOpId: review.opId,
  answerable: answerableFindings(
    input.session,
    review.opId,
    input.stoppedReview,
  ),
})

/**
 * What the correction brief takes from `inputs` about its trees: the tree,
 * the reviewed tree, the changes logged since the review with their
 * patches (dogfood-25 owner ruling 5) and those logged before it,
 * compared (dogfood-37).
 */
export const briefTreesOf = (inputs: CorrectionInputs) => ({
  tree: inputs.tree,
  reviewedTree: inputs.reviewedTree,
  loggedChanges: inputs.logged,
  earlierChanges: inputs.earlier,
})

/**
 * The changes logged since the review as the correction brief shows them:
 * `logged`, with the operations of those snapshot `tree` holds, so a change
 * the tree does not hold, as after a back-up to the review, is listed as
 * history and not kept (finding F3 of review mxdipt2p-ex8mkr; finding F2
 * of review mxdjoba3-z7tiuj).
 */
const correctionChangesOf = (
  session: OpenSession,
  tree: Revision,
  logged: LoggedChanges,
): CorrectionChanges => ({
  ...logged,
  inTree: changesInTreeOf(session, tree),
})

/**
 * Batch I's consent events: the review checked, with the changes logged
 * since it when the snapshot is not the reviewed tree (dogfood-25 owner
 * ruling 2), and the handoff approved, with the owner's findings file's
 * hash.
 */
export const consentOf = (session: OpenSession, inputs: CorrectionInputs) => [
  reviewCheckedOf({
    sessionId: session.opened.sessionId,
    reviewOpId: inputs.review.opId,
    reviewedTree: inputs.reviewedTree,
    tree: inputs.tree,
    postReviewChanges: session.postReviewChanges,
  }),
  new HandoffApproved({
    sessionId: session.opened.sessionId,
    fromOpId: inputs.review.opId,
    toRole: Roles.Corrector,
    tree: inputs.tree,
    findingsSha256: Option.some(inputs.findings.sha256),
    attests: Attestations.QuiescenceAndInspection,
  }),
]
