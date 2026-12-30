// The state of each settlement of the open session when the fold ends
// (dogfood-56, "Terms"; rulings 8 and 9): lapsed when its change is not in
// the current change list; in force when a review covers the change and
// the current tree is not the tree handed to the review that raised the
// finding; awaiting otherwise. A review covers a change when it is usable
// and on the current line, the change was in the current change list at
// its `Intended`, it was handed the current tree, its own kept end tree is
// that tree too (coordinator ruling A), and the worktree is the
// current tree as far as the log says: no implementation or correction is
// running or interrupted, the last attempt on the current line is not one
// that ended unusable, and no restore is held. The first covering review
// on the line is the one cited. Pure and total.
import { Array as Arr, HashMap, HashSet, Option } from "effect"
import type { ChangeAuthor } from "../domain/change-events.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import {
  type FindingSettled,
  SettlementAwaiting,
  SettlementInForce,
  SettlementLapsed,
  type SettlementShown,
  type SettlementState,
} from "../domain/settlement-events.ts"
import { resolvedTree } from "./session-current-tree.ts"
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

/**
 * Each settlement of `open` in log order with its state, who logged its
 * change and whether its finding is overruled; one whose change the
 * session never logged is left out.
 */
export const settlementsOf = (
  open: OpenRunning,
): ReadonlyArray<SettlementShown> => {
  const current = resolvedTree(open)
  const trusted = worktreeTrusted(open)
  return Arr.getSomes(
    Arr.map(open.changeLists.settled, (settled) =>
      Option.map(authorOf(open, settled.changeOpId), (by) => ({
        settled,
        by,
        overruled: HashSet.has(
          open.changeLists.overruled,
          qualifiedFindingId(settled.reviewOpId, settled.findingId),
        ),
        state: stateOf(open, trusted ? current : Option.none(), settled),
      })),
    ),
  )
}

/**
 * The first review on the current line of `open` that covers change
 * `changeOpId` on tree `current`: none when the worktree cannot be taken
 * for the current tree, so `current` is none.
 */
export const coveringReview = (
  open: OpenRunning,
  current: Option.Option<Revision>,
  changeOpId: OpId,
): Option.Option<OpId> =>
  Option.flatMap(current, (tree) =>
    Arr.findFirst(currentLine(open.line), (opId) =>
      covers(open, tree, changeOpId, opId),
    ),
  )

/** A settlement's state (see the module comment). */
const stateOf = (
  open: OpenRunning,
  current: Option.Option<Revision>,
  settled: FindingSettled,
): SettlementState =>
  Arr.contains(open.changeLists.current, settled.changeOpId)
    ? Option.match(inForceBy(open, current, settled), {
        onNone: (): SettlementState => new SettlementAwaiting(),
        onSome: (reviewOpId) => new SettlementInForce({ reviewOpId }),
      })
    : new SettlementLapsed()

/**
 * The review that puts `settled` in force on `current`: the first that
 * covers its change, unless `current` is the tree its finding was raised
 * against.
 */
const inForceBy = (
  open: OpenRunning,
  current: Option.Option<Revision>,
  settled: FindingSettled,
): Option.Option<OpId> =>
  raisedOn(open.line, settled.reviewOpId, current)
    ? Option.none()
    : coveringReview(open, current, settled.changeOpId)

/**
 * Whether `current` is the tree handed to review `reviewOpId`, the one
 * that raised the finding; false when the log has no such tree.
 */
const raisedOn = (
  line: SessionLine,
  reviewOpId: OpId,
  current: Option.Option<Revision>,
): boolean =>
  Option.exists(
    Option.flatMap(attemptOf(line, reviewOpId), (attempt) => attempt.tree),
    (tree) => Option.contains(current, tree),
  )

/**
 * Whether review `opId` covers change `changeOpId` on `tree`: it is a
 * usable review, handed `tree`, launched with the change in the current
 * change list, and its own end tree was kept and is `tree` too, so the
 * worktree did not change while it ran (coordinator ruling A, R2).
 */
const covers = (
  open: OpenRunning,
  tree: Revision,
  changeOpId: OpId,
  opId: OpId,
): boolean =>
  Option.exists(
    attemptOf(open.line, opId),
    (attempt) =>
      attempt.role === Roles.Reviewer &&
      finishedUsable(attempt) &&
      Option.contains(attempt.tree, tree),
  ) &&
  Option.contains(HashMap.get(open.keptTrees.ends, opId), tree) &&
  Option.exists(HashMap.get(open.changeLists.atLaunch, opId), (list) =>
    Arr.contains(list, changeOpId),
  )

/**
 * Whether the worktree may be taken for the current tree: no
 * implementation or correction runs or was interrupted, the last attempt
 * on the current line is not an edit that ended unusable, and no restore
 * is held.
 */
const worktreeTrusted = (open: OpenRunning): boolean =>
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

/** Who logged change `changeOpId` of the open session, if it did. */
const authorOf = (
  open: OpenRunning,
  changeOpId: OpId,
): Option.Option<ChangeAuthor> =>
  Option.map(
    Arr.findFirst(
      open.changes,
      (counted) => counted.change.opId === changeOpId,
    ),
    (counted) => counted.change.by,
  )
