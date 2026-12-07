// The end of an attempt, before batch F (attempt-run.ts): its end tree,
// kept by ref (dogfood-8), and the end-of-step protected-path check
// (Codex editing design, "Protected names at any depth"; owner, D2 of
// 2026-12-07). The check reads the paths changed between the attempt's
// start tree and its end tree with `git diff-tree -r -z --no-renames`
// through the pinned runner (`pathChangesBetween`), and Features decides.
// With no end tree kept there is nothing to judge: the next launch already
// refuses a current tree never kept (`CurrentTreeUnknown`).
import { Effect, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import { KeptAtEnd } from "../domain/kept-points.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import type { Role } from "../domain/roles.ts"
import type { SnapshotKept } from "../domain/retry-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  checkedEditingOutcome,
  needsProtectedCheck,
  uncheckedOutcome,
} from "../features/protected-paths.ts"
import { pathChangesBetween } from "./path-changes.ts"
import type { ChangedPathsUnread } from "./session-errors.ts"
import type { SessionContext } from "./session-context.ts"

/** What the check judges: the attempt, its two trees and its verdict. */
export interface AttemptTrees {
  readonly session: OpenSession
  readonly opId: OpId
  /** The tree the attempt started from, kept before its batch I. */
  readonly start: Revision
  /** The end tree, when its snapshot was kept. */
  readonly end: Option.Option<SnapshotKept>
  /** The client's verdict, from `classifyAttempt`. */
  readonly outcome: StepOutcome
}

/**
 * The attempt's end tree: a fresh snapshot from the session's base after
 * the client exited, kept on `refs/tarlatan/<sessionId>/<opId>/end`
 * (dogfood-8 owner ruling 3), a review's included, so a worktree that
 * changed during a review shows as an end tree unlike its start. None
 * when the snapshot, its attribute checks or the ref write fail: batch F
 * still records `Finished` and `ReportRecorded`, and status names the
 * attempt as having no kept end tree. A finished client run is never
 * left incomplete by a snapshot.
 */
export const keptEnd = (
  context: SessionContext,
  session: OpenSession,
  opId: OpId,
) =>
  Effect.option(
    context.capabilities.keeper(session.opened.worktree).takeAndKeep({
      sessionId: session.opened.sessionId,
      point: new KeptAtEnd({ opId }),
      base: session.opened.baseRevision,
    }),
  )

/**
 * The outcome batch F records for an attempt of `role`: the client's
 * verdict, or, for a clean implement or correct with an end tree kept,
 * `ProtectedPathChanged` when a changed path holds a protected name (D2).
 * A failed read of the changed paths warns and gives `Unclassified`, so an
 * attempt the check could not judge is never usable. Never fails.
 */
export const checkedOutcome = (
  context: SessionContext,
  role: Role,
  trees: AttemptTrees,
): Effect.Effect<StepOutcome> =>
  needsProtectedCheck(role, trees.outcome)
    ? Option.match(trees.end, {
        onNone: () => Effect.succeed(trees.outcome),
        onSome: (end) => judged(context, trees, end.tree),
      })
    : Effect.succeed(trees.outcome)

/** Reads the paths from the start tree to `end` and judges them. */
const judged = (
  context: SessionContext,
  trees: AttemptTrees,
  end: Revision,
): Effect.Effect<StepOutcome> =>
  pathChangesBetween(
    context.capabilities.handoffGit(trees.session.opened.worktree),
    trees.start,
    end,
  ).pipe(
    Effect.map((changes) => checkedEditingOutcome(trees.outcome, changes)),
    Effect.catchTag("ChangedPathsUnread", (unread) =>
      uncheckedWith(context, trees.opId, unread),
    ),
  )

/** Warns that attempt `opId` was not judged, and gives `Unclassified`. */
const uncheckedWith = (
  context: SessionContext,
  opId: OpId,
  unread: ChangedPathsUnread,
) =>
  Effect.as(
    context.capabilities.warn(
      `tarlatan: could not read the paths attempt ${opId} changed ` +
        `(${unread.reason}), so the protected-path check could not judge ` +
        "it; it is recorded Unclassified",
    ),
    uncheckedOutcome,
  )
