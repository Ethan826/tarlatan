// The session's line (v0.2.0 design, "Retry and back-up", "The session's
// line"; dogfood-8b owner ruling 3): from the open session's events, each
// attempt's parent, the position, the current line, the superseded and
// withdrawn attempts, the corrections counted, the reviewed tree and the
// back-up targets. Pure; the session fold steps it with every event of
// the open session, and Program and status read it through `lineOf`.
//
// - An attempt's parent is the position when its `Intended` was appended.
// - The position is the last finished attempt, except that `StepRetried`
//   puts it back where the withdrawn attempt started and `BackedUp` moves
//   it to the target.
// - The current line is the chain of parents from the position to the
//   open; a finished attempt off it is superseded; an attempt named by
//   `StepRetried` is withdrawn and on no line.
// - A review's tree is the tree of the reviewer's `HandoffApproved` that
//   immediately precedes its `Intended` in the same batch.
import { Array as Arr, Match, Option, Schema } from "effect"
import {
  type BackedUp,
  type BackUpTarget,
  type HandoffApproved,
  type Intended,
  type Finished,
  type ProjectEvent,
  SessionClosed,
  SessionOpened,
  type StepRetried,
} from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import {
  type SessionLine,
  attemptOf,
  isUnfinished,
  isWithdrawn,
} from "./session-line-model.ts"
import { supersededAttempts } from "./session-line-walk.ts"
export {
  backUpTargets,
  reviewedTreeOf,
  lineReport,
} from "./session-line-targets.ts"

export {
  currentLine,
  onCurrentLine,
  supersededAttempts,
  correctionsCounted,
} from "./session-line-walk.ts"

export { attemptOf, isWithdrawn } from "./session-line-model.ts"
export type { LineAttempt, SessionLine } from "./session-line-model.ts"

/** The line of a session just opened: no attempt, the position at the open. */
export const openLine = (opened: SessionOpened): SessionLine => ({
  sessionId: opened.sessionId,
  attempts: [],
  position: Option.none(),
  withdrawn: [],
  decided: [],
  keptCounted: [],
  requestedKeepCount: false,
  handedTree: Option.none(),
})

/**
 * The open session's line after `log`, or none when no session is open:
 * a `SessionOpened` starts a fresh line, a `SessionClosed` naming the open
 * session ends it, and every other event steps it.
 */
export const lineOf = (
  log: ReadonlyArray<ProjectEvent>,
): Option.Option<SessionLine> =>
  Arr.reduce(log, Option.none<SessionLine>(), (current, event) =>
    Schema.is(SessionOpened)(event)
      ? Option.some(openLine(event))
      : Schema.is(SessionClosed)(event)
        ? Option.filter(current, (line) => line.sessionId !== event.sessionId)
        : Option.map(current, (line) => stepLine(line, event)),
  )

/**
 * The line after one event of the open session (see the module comment).
 * Events naming another session change nothing but the handed tree, which
 * only the event right after a reviewer's handoff may take.
 */
export const stepLine = (
  line: SessionLine,
  event: ProjectEvent,
): SessionLine => {
  const stepped = Match.value(event).pipe(
    Match.tag("Intended", (intent) => withIntent(line, intent)),
    Match.tag("Finished", (finish) => withFinish(line, finish)),
    Match.tag("StepRetried", (retried) =>
      retried.sessionId === line.sessionId ? withRetry(line, retried) : line,
    ),
    Match.tag("BackUpRequested", (requested) =>
      requested.sessionId === line.sessionId
        ? { ...line, requestedKeepCount: requested.keepCount }
        : line,
    ),
    Match.tag("BackedUp", (backedUp) =>
      backedUp.sessionId === line.sessionId ? withBackUp(line, backedUp) : line,
    ),
    Match.orElse(() => line),
  )
  return { ...stepped, handedTree: reviewerTree(line, event) }
}

/**
 * The tree a reviewer's handoff in this session hands on; none after any other
 * event.
 */
const reviewerTree = (
  line: SessionLine,
  event: ProjectEvent,
): Option.Option<Revision> =>
  Match.value(event).pipe(
    Match.tag("HandoffApproved", (handoff: HandoffApproved) =>
      handoff.sessionId === line.sessionId && handoff.toRole === Roles.Reviewer
        ? Option.some(handoff.tree)
        : Option.none(),
    ),
    Match.orElse(() => Option.none<Revision>()),
  )

/**
 * A new attempt whose parent is the position; a review takes the tree just
 * handed to it.
 */
const withIntent = (line: SessionLine, intent: Intended): SessionLine => ({
  ...line,
  attempts: Arr.append(line.attempts, {
    opId: intent.opId,
    role: intent.step.role,
    parent: line.position,
    outcome: Option.none(),
    tree: intent.step.role === Roles.Reviewer ? line.handedTree : Option.none(),
  }),
})

/**
 * The first `Finished` of a known attempt that is not withdrawn records its
 * outcome and moves the position to it; any other changes nothing.
 */
const withFinish = (line: SessionLine, finish: Finished): SessionLine =>
  Option.isSome(Option.filter(attemptOf(line, finish.opId), isUnfinished)) &&
  !isWithdrawn(line, finish.opId)
    ? {
        ...line,
        attempts: Arr.map(line.attempts, (attempt) =>
          attempt.opId === finish.opId
            ? { ...attempt, outcome: Option.some(finish.outcome) }
            : attempt,
        ),
        position: Option.some(finish.opId),
      }
    : line

/**
 * `StepRetried` withdraws an unfinished attempt of the line and puts the
 * position back at its parent, where it started; an attempt that is
 * unknown, finished or already withdrawn changes nothing.
 */
const withRetry = (line: SessionLine, retried: StepRetried): SessionLine =>
  Option.match(
    Option.filter(
      attemptOf(line, retried.endedOpId),
      (attempt) => isUnfinished(attempt) && !isWithdrawn(line, attempt.opId),
    ),
    {
      onNone: () => line,
      onSome: (attempt) => ({
        ...line,
        withdrawn: Arr.append(line.withdrawn, attempt.opId),
        position: attempt.parent,
      }),
    },
  )

/**
 * `BackedUp` moves the position to its target, the open or a finished
 * attempt that is not withdrawn (another target changes nothing). Every
 * correction it newly supersedes has its count decided now, by the
 * `keepCount` of the request it answers: a later back-up never changes a
 * decision (second review, finding 3).
 */
const withBackUp = (line: SessionLine, backedUp: BackedUp): SessionLine =>
  Option.match(targetPosition(line, backedUp.target), {
    onNone: () => line,
    onSome: (position) => {
      const moved = { ...line, position }
      const newly = Arr.filter(
        supersededCorrections(moved),
        (opId) => !Arr.contains(line.decided, opId),
      )
      return {
        ...moved,
        decided: Arr.appendAll(line.decided, newly),
        keptCounted: line.requestedKeepCount
          ? Arr.appendAll(line.keptCounted, newly)
          : line.keptCounted,
      }
    },
  })

/**
 * The superseded corrector attempts: the only attempts whose count a back-up
 * decides.
 */
const supersededCorrections = (line: SessionLine): ReadonlyArray<OpId> =>
  Arr.filter(supersededAttempts(line), (opId) =>
    Option.exists(
      attemptOf(line, opId),
      (attempt) => attempt.role === Roles.Corrector,
    ),
  )

/**
 * The position a back-up target names, if the line can move there: some none
 * for the open.
 */
const targetPosition = (
  line: SessionLine,
  target: BackUpTarget,
): Option.Option<Option.Option<OpId>> =>
  Match.valueTags(target, {
    BackUpToOpen: () => Option.some(Option.none<OpId>()),
    BackUpToAttempt: (to) =>
      Option.map(
        Option.filter(
          attemptOf(line, to.opId),
          (attempt) =>
            !isUnfinished(attempt) && !isWithdrawn(line, attempt.opId),
        ),
        (attempt) => Option.some(attempt.opId),
      ),
  })
