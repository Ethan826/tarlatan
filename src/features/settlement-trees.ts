// The tests of trees and trust that a settlement's state rests on
// (dogfood-56, "Terms"; coordinator ruling A): whether an attempt is a
// usable review, whether it was handed a tree, the tree kept at its end,
// and whether the worktree may be taken for the current tree. Both the
// state (settlement-states.ts) and the reason a review does not count
// (settlement-not-counted.ts; dogfood-57 ruling 2) are built from these,
// so the two cannot disagree. Pure and total.
import { Array as Arr, HashMap, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import {
  attemptOf,
  isUnfinished,
  isWithdrawn,
  type LineAttempt,
  type SessionLine,
} from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"
import type { OpenRunning } from "./session-running.ts"
import { usable } from "./step-outcome.ts"

/** Whether `attempt` is a review that finished usable. */
export const usableReview = (attempt: LineAttempt): boolean =>
  attempt.role === Roles.Reviewer && finishedUsable(attempt)

/** Whether `attempt` was handed `tree`; false when no tree is logged. */
export const handedTree = (attempt: LineAttempt, tree: Revision): boolean =>
  Option.contains(attempt.tree, tree)

/** The tree tarlatan kept at the end of attempt `opId`, if it kept one. */
export const keptEndOf = (
  open: OpenRunning,
  opId: OpId,
): Option.Option<Revision> => HashMap.get(open.keptTrees.ends, opId)

/** Whether the tree kept at the end of attempt `opId` is `tree`. */
export const endKeptOn = (
  open: OpenRunning,
  opId: OpId,
  tree: Revision,
): boolean => Option.contains(keptEndOf(open, opId), tree)

/**
 * Whether the worktree may be taken for the current tree: no
 * implementation or correction runs or was interrupted, the last attempt
 * on the current line is not an edit that ended unusable, and no restore
 * is held.
 */
export const worktreeTrusted = (open: OpenRunning): boolean =>
  !Arr.some(open.line.attempts, (attempt) => runningEdit(open.line, attempt)) &&
  !Option.exists(lastOnLine(open.line), unusableEdit) &&
  Option.isNone(open.session.heldRestore)

/** The last attempt on the current line of `line`; none at the open. */
const lastOnLine = (line: SessionLine): Option.Option<LineAttempt> =>
  Option.flatMap(Arr.last(currentLine(line)), (opId) => attemptOf(line, opId))

/** Whether `attempt` is an edit with no `Finished` that no retry withdrew. */
const runningEdit = (line: SessionLine, attempt: LineAttempt): boolean =>
  attempt.role !== Roles.Reviewer &&
  isUnfinished(attempt) &&
  !isWithdrawn(line, attempt.opId)

/** Whether `attempt` is an edit that finished unusable. */
const unusableEdit = (attempt: LineAttempt): boolean =>
  attempt.role !== Roles.Reviewer &&
  Option.isSome(attempt.outcome) &&
  !finishedUsable(attempt)

/** Whether `attempt` finished with an outcome usable for its role. */
const finishedUsable = (attempt: LineAttempt): boolean =>
  Option.exists(attempt.outcome, (outcome) => usable(attempt.role, outcome))
