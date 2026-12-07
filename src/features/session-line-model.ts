// The session line's data: one attempt and the line of them, with the lookups
// by operation id, apart from the fold that builds it and the walks over it.
import { Array as Arr, Option } from "effect"
import type { OpId, Revision } from "../domain/ids.ts"
import type { StepOutcome } from "../domain/outcomes.ts"
import type { Role } from "../domain/roles.ts"
import type { SessionId } from "../domain/session.ts"

/**
 * One attempt as the line sees it: its operation and role, its parent
 * (the attempt awaiting handoff when it was launched, none for the open),
 * its outcome once finished, and, for a review, the tree it was handed.
 */
export interface LineAttempt {
  readonly opId: OpId
  readonly role: Role
  readonly parent: Option.Option<OpId>
  readonly outcome: Option.Option<StepOutcome>
  readonly tree: Option.Option<Revision>
}

/**
 * The open session's line as folded so far: its attempts in log order,
 * the position (none for the open), the withdrawn attempts, the
 * superseded corrections whose count a `BackedUp` already decided and those
 * of them it kept counted, the `keepCount` of the latest back-up request,
 * and the tree of a reviewer's handoff just folded, which the next
 * `Intended` of a review takes.
 */
export interface SessionLine {
  readonly sessionId: SessionId
  readonly attempts: ReadonlyArray<LineAttempt>
  readonly position: Option.Option<OpId>
  readonly withdrawn: ReadonlyArray<OpId>
  readonly decided: ReadonlyArray<OpId>
  readonly keptCounted: ReadonlyArray<OpId>
  readonly requestedKeepCount: boolean
  readonly handedTree: Option.Option<Revision>
}

/** The attempt `opId` of the line, if it was launched in this session. */
export const attemptOf = (
  line: SessionLine,
  opId: OpId,
): Option.Option<LineAttempt> =>
  Arr.findFirst(line.attempts, (attempt) => attempt.opId === opId)

/** Whether an attempt has no outcome yet. */
export const isUnfinished = (attempt: LineAttempt): boolean =>
  Option.isNone(attempt.outcome)

/** Whether `StepRetried` withdrew attempt `opId`. */
export const isWithdrawn = (line: SessionLine, opId: OpId): boolean =>
  Arr.contains(line.withdrawn, opId)

/**
 * Attempt `opId` when the line accepts a `Finished` or a `StepRetried` of
 * it: known, unfinished and not withdrawn; none otherwise. The line's fold
 * and the current tree's step both ask this one lookup (dogfood-22 review 8
 * F3), so they never disagree on which event the line took.
 */
export const acceptingAttempt = (
  line: SessionLine,
  opId: OpId,
): Option.Option<LineAttempt> =>
  Option.filter(
    attemptOf(line, opId),
    (attempt) => isUnfinished(attempt) && !isWithdrawn(line, attempt.opId),
  )
