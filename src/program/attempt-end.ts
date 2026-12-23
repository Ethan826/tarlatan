// The end of an attempt, before batch F (attempt-run.ts): its end tree,
// kept by ref (dogfood-8), and the end-of-step protected-path check
// (Codex editing design, "Protected names at any depth"; owner, D2 of
// 2026-12-07). The check reads the paths changed between the attempt's
// start tree and its end tree with `git diff-tree -r -z --no-renames`
// through the pinned runner (`pathChangesBetween`), and the ignored
// untracked protected paths before and after the client ran, which no
// snapshot holds (review finding R1 of 2026-12-08); Features decides.
// With no end tree kept there is nothing to judge: the next launch already
// refuses a current tree never kept (`CurrentTreeUnknown`).
import { Array as Arr, Effect, Option, Result, String } from "effect"
import type { PathChange } from "../domain/change-events.ts"
import { PathsDeleted } from "../domain/editing-events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { KeptAtEnd } from "../domain/kept-points.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import type { IgnoredEntry } from "../domain/protected-names.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { SnapshotKept } from "../domain/retry-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  checkedEditingOutcome,
  deletedPaths,
  ignoredProtectedChanged,
  needsProtectedCheck,
  uncheckedOutcome,
} from "../features/protected-paths.ts"
import { editingVerdict } from "../features/role-verdict.ts"
import {
  type AttemptExit,
  type DecodedAttempt,
  classifyAttempt,
} from "../features/step-outcome.ts"
import { pathChangesBetween } from "./path-changes.ts"
import type { ChangedPathsUnread } from "./session-errors.ts"
import type { SessionContext } from "./session-context.ts"
import type { IgnoredGit } from "./session-git.ts"

/**
 * The ignored protected paths at an attempt's start, or why they could
 * not be read (review finding R1 of 2026-12-08); an unread start makes a
 * clean editing attempt `Unclassified`.
 */
export type IgnoredAtStart = Result.Result<
  ReadonlyArray<IgnoredEntry>,
  ChangedPathsUnread
>

/** What an attempt's start leaves for the check, from batch I. */
export interface AttemptStart {
  readonly session: OpenSession
  readonly intent: { readonly opId: OpId }
  /** The start tree, kept in batch I, which the protected-path check reads. */
  readonly startTree: Revision
  /** The ignored protected paths before the client ran. */
  readonly ignoredAtStart: IgnoredAtStart
}

/** What the check judges: the attempt's start, its end tree and verdict. */
interface AttemptTrees {
  readonly start: AttemptStart
  /** The end tree, when its snapshot was kept. */
  readonly end: Option.Option<SnapshotKept>
  /** The client's verdict, from `classifyAttempt`. */
  readonly outcome: StepOutcome
}

/**
 * The ignored protected paths before an attempt of `role` runs: read for
 * an implement or correct, whose end the check judges; none for a review.
 */
export const ignoredAtStart = (
  context: SessionContext,
  role: Role,
  session: OpenSession,
): Effect.Effect<IgnoredAtStart> =>
  role === Roles.Reviewer
    ? Effect.succeed(Result.succeed(Arr.empty()))
    : Effect.result(
        context.capabilities
          .handoffGit(session.opened.worktree)
          .ignoredProtected(),
      )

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
 * What the check leaves for batch F: the outcome, and the attempt's
 * `PathsDeleted` when it read the changed paths and some were deleted
 * (D3).
 */
export interface CheckedAttempt {
  readonly outcome: StepOutcome
  readonly deleted: Option.Option<PathsDeleted>
}

/**
 * The outcome batch F records for an attempt of `step.role`: the client's
 * verdict, or, for a clean implement or correct with an end tree kept,
 * `ProtectedPathChanged` when a changed path holds a protected name (D2),
 * tracked or ignored, with the tracked paths it deleted (D3). A failed
 * read of the changed paths or of the ignored ones, at the start or now,
 * warns and gives `Unclassified`, so an attempt the check could not judge
 * is never usable. Finally a clean edit that reported incomplete work
 * becomes `Unclassified` (dogfood-45 ruling 3a). Never fails.
 */
export const checkedOutcome = (
  context: SessionContext,
  step: { readonly role: Role },
  start: AttemptStart,
  end: Option.Option<SnapshotKept>,
  observed: { readonly exit: AttemptExit; readonly decoded: DecodedAttempt },
): Effect.Effect<CheckedAttempt> => {
  const outcome = classifyAttempt(step.role, observed.exit, observed.decoded)
  return needsProtectedCheck(step.role, outcome)
    ? Option.match(end, {
        onNone: () => Effect.succeed(unjudged(outcome)),
        onSome: (kept) => judged(context, { start, end, outcome }, kept.tree),
      }).pipe(
        Effect.map(completeEditing(observed.decoded.workIncomplete ?? false)),
      )
    : Effect.succeed(unjudged(outcome))
}

/** Weighs the handoff marker only after the clean editor's path check. */
const completeEditing =
  (workIncomplete: boolean) => (checked: CheckedAttempt) => ({
    ...checked,
    outcome: editingVerdict(checked.outcome, workIncomplete),
  })

/** An outcome the check did not read paths for: no deletions. */
const unjudged = (outcome: StepOutcome): CheckedAttempt => ({
  outcome,
  deleted: Option.none(),
})

/**
 * Reads the paths from the start tree to `end` and the ignored protected
 * paths now, and judges them.
 */
const judged = (
  context: SessionContext,
  trees: AttemptTrees,
  end: Revision,
): Effect.Effect<CheckedAttempt> => {
  const git = context.capabilities.handoffGit(
    trees.start.session.opened.worktree,
  )
  return Effect.all([
    pathChangesBetween(git, trees.start.startTree, end),
    ignoredChanges(git, trees.start.ignoredAtStart),
  ]).pipe(
    Effect.map(([changes, ignored]): CheckedAttempt => ({
      outcome: checkedEditingOutcome(trees.outcome, changes, ignored),
      deleted: deletionsOf(trees.start, changes),
    })),
    Effect.catchTag("ChangedPathsUnread", (unread) =>
      Effect.map(
        uncheckedWith(context, trees.start.intent.opId, unread),
        unjudged,
      ),
    ),
  )
}

/** The ignored protected paths changed since `before` was read. */
const ignoredChanges = (git: IgnoredGit, before: IgnoredAtStart) =>
  Effect.map(
    Effect.zip(Effect.fromResult(before), git.ignoredProtected()),
    ([earlier, now]) => ignoredProtectedChanged(earlier, now),
  )

/** The attempt's `PathsDeleted` for `changes`; none with no deletion. */
const deletionsOf = (
  start: AttemptStart,
  changes: ReadonlyArray<PathChange>,
): Option.Option<PathsDeleted> =>
  Option.map(
    Arr.match(deletedPaths(changes), {
      onEmpty: () => Option.none(),
      onNonEmpty: Option.some,
    }),
    (paths) =>
      new PathsDeleted({
        sessionId: start.session.opened.sessionId,
        opId: start.intent.opId,
        paths,
      }),
  )

/** Warns that attempt `opId` was not judged, and gives `Unclassified`. */
const uncheckedWith = (
  context: SessionContext,
  opId: OpId,
  unread: ChangedPathsUnread,
) =>
  Effect.as(
    context.capabilities.warn(
      String.ReducerConcat.combineAll([
        `tarlatan: could not read the paths attempt ${opId} changed `,
        `(${unread.reason}), so the protected-path check could not judge `,
        "it; it is recorded Unclassified",
      ]),
    ),
    uncheckedOutcome,
  )
