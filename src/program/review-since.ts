// What a `since-last` review's brief is built from (client selection design,
// "The scoped brief"; dogfood-23 owner rulings 11 and 18): the last usable
// review on the line and the tree it was handed; the paths changed between
// that tree and the snapshot, from `git diff-tree` through the pinned
// runner; the findings in play; and the owner's rulings on them. When a
// usable correction follows the last review on the current line, the
// findings are the file that correction received, which the review's observe
// step read and verified before the snapshot (review-since-copy.ts); the
// brief takes that text and does not read the copy again (correction 2,
// finding F2). Otherwise they are the last review's recorded findings,
// rendered as the draft renders them. Also the changed paths between two
// trees, which both path lists of a review brief read.
import { Array as Arr, Effect, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import type { Ruling } from "../domain/rulings.ts"
import type { OpenSession, ReviewedPoint } from "../domain/session-state.ts"
import { recordedFindings } from "../features/rulings.ts"
import type { SinceLast } from "../format/brief-since.ts"
import { renderFindingsDraft } from "../format/findings.ts"
import { decodeNameStatus } from "../format/name-status.ts"
import type { PrepareInput } from "./launch-plan.ts"
import {
  type CheckedCopy,
  copyTextOf,
  correctionAfter,
} from "./review-since-copy.ts"
import type { SessionContext } from "./session-context.ts"
import { ChangedPathsUnread } from "./session-errors.ts"

/** The exit code of a git command that succeeded. */
const successExit = 0

/**
 * The paths that differ between `from` and `tree`, from `git diff-tree -r
 * --name-status -z` through the session's pinned runner, decoded.
 */
export const changedPathsBetween = (
  context: SessionContext,
  session: OpenSession,
  from: Revision,
  tree: Revision,
) =>
  Effect.gen(function* () {
    const git = context.capabilities.handoffGit(session.opened.worktree)
    const output = yield* git.changedPaths(from, tree)
    if (output.exitCode !== successExit)
      return yield* new ChangedPathsUnread({ reason: output.stderr })
    return yield* Effect.mapError(
      Effect.fromResult(decodeNameStatus(output.stdout)),
      (issue) => new ChangedPathsUnread({ reason: issue.reason }),
    )
  })

/**
 * The section's inputs for a review of snapshot `tree` since the last
 * usable review on the line (see the module comment). When a correction
 * follows that review, its findings are the text of `copy`, which the
 * observe step read and verified before the snapshot; the copy is not read
 * again. The rules refused `since-last` with no such review, and the
 * observe step read the copy of that same correction from the same log, so
 * the absence of either here is a fault.
 */
export const sinceLastOf = (
  context: SessionContext,
  input: PrepareInput,
  tree: Revision,
  copy: Option.Option<CheckedCopy>,
) =>
  Effect.gen(function* () {
    const { session } = input
    const last = yield* Effect.fromOption(session.lastReview)
    const correction = correctionAfter(input.line, last.opId)
    const paths = changedPathsBetween(context, session, last.tree, tree)
    const since: SinceLast = {
      sinceTree: last.tree,
      tree,
      changedPaths: yield* paths,
      findings: yield* Option.match(correction, {
        onNone: () => Effect.succeed(recordedFindingsText(session, last)),
        onSome: (opId) => Effect.fromOption(copyTextOf(copy, opId)),
      }),
      fromCorrection: Option.isSome(correction),
      rulings: rulingsOn(session, last.opId),
    }
    return since
  })

/** The last review's recorded findings, as the findings draft shows them. */
const recordedFindingsText = (session: OpenSession, last: ReviewedPoint) =>
  renderFindingsDraft(
    last.opId,
    Option.getOrElse(recordedFindings(session, last.opId), () => Arr.empty()),
  )

/** The owner's rulings that overrule a finding of review `reviewOpId`. */
const rulingsOn = (
  session: OpenSession,
  reviewOpId: OpId,
): ReadonlyArray<Ruling> =>
  Arr.filter(session.rulings, (ruling) =>
    Arr.some(
      session.overrules,
      (overrule) =>
        overrule.reviewOpId === reviewOpId && overrule.rulingId === ruling.id,
    ),
  )
