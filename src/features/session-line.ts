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
import { Array as Arr, HashMap, HashSet, Match, Option, Schema } from "effect"
import {
  type BackedUp,
  BackUpToAttempt,
  BackUpToOpen,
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
import type { StepOutcome } from "../domain/outcomes.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { SessionId } from "../domain/session.ts"
import {
  type LineReport,
  type LineStanding,
  OnCurrentLine,
  Superseded,
  Unfinished,
  Withdrawn,
} from "../domain/session-state.ts"
import { usable } from "./step-outcome.ts"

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

/** The tree a reviewer's handoff in this session hands on; none after any other event. */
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

/** A new attempt whose parent is the position; a review takes the tree just handed to it. */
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

/** The superseded corrector attempts: the only attempts whose count a back-up decides. */
const supersededCorrections = (line: SessionLine): ReadonlyArray<OpId> =>
  Arr.filter(supersededAttempts(line), (opId) =>
    Option.exists(
      attemptOf(line, opId),
      (attempt) => attempt.role === Roles.Corrector,
    ),
  )

/** The position a back-up target names, if the line can move there: some none for the open. */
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

/** The attempt `opId` of the line, if it was launched in this session. */
export const attemptOf = (
  line: SessionLine,
  opId: OpId,
): Option.Option<LineAttempt> =>
  Arr.findFirst(line.attempts, (attempt) => attempt.opId === opId)

/** Whether an attempt has no outcome yet. */
const isUnfinished = (attempt: LineAttempt): boolean =>
  Option.isNone(attempt.outcome)

/** Whether `StepRetried` withdrew attempt `opId`. */
export const isWithdrawn = (line: SessionLine, opId: OpId): boolean =>
  Arr.contains(line.withdrawn, opId)

/**
 * The current line: the chain of parents from the position back to the
 * open, oldest first; empty when the position is the open. A chain that
 * repeats an attempt, which no log tarlatan writes can make, stops there.
 */
export const currentLine = (line: SessionLine): ReadonlyArray<OpId> =>
  chainFrom(line, line.position)

/** One step of the walk from a point back to the open: the point reached and the attempts walked past. */
interface ChainStep {
  readonly point: Option.Option<OpId>
  readonly seen: HashSet.HashSet<OpId>
}

/**
 * The chain from `point` back to the open, oldest first, stopping before
 * an attempt it already walked past. The attempts are indexed once, so
 * the walk is linear in its length (task review finding F5).
 */
const chainFrom = (
  line: SessionLine,
  point: Option.Option<OpId>,
): ReadonlyArray<OpId> => {
  const parents = parentsOf(line)
  const link = (step: ChainStep): Option.Option<readonly [OpId, ChainStep]> =>
    Option.map(
      Option.filter(step.point, (opId) => !HashSet.has(step.seen, opId)),
      (opId): readonly [OpId, ChainStep] => [
        opId,
        {
          point: Option.flatten(HashMap.get(parents, opId)),
          seen: HashSet.add(step.seen, opId),
        },
      ],
    )
  return Arr.reverse(
    Arr.unfold<ChainStep, OpId>({ point, seen: HashSet.empty() }, link),
  )
}

/** Each attempt's parent by its opId; the first attempt of an opId wins, as {@link attemptOf} finds it. */
const parentsOf = (
  line: SessionLine,
): HashMap.HashMap<OpId, Option.Option<OpId>> =>
  HashMap.fromIterable(
    Arr.map(
      Arr.reverse(line.attempts),
      (attempt): readonly [OpId, Option.Option<OpId>] => [
        attempt.opId,
        attempt.parent,
      ],
    ),
  )

/**
 * Whether an attempt is on the current line, as a test computed once for
 * the line, so a caller asking about many attempts walks the line once
 * (task review finding F5).
 */
export const onCurrentLine = (line: SessionLine): ((opId: OpId) => boolean) => {
  const current = HashSet.fromIterable(currentLine(line))
  return (opId) => HashSet.has(current, opId)
}

/** The finished attempts off the current line, in log order: superseded. Withdrawn attempts are on no line and never here. */
export const supersededAttempts = (line: SessionLine): ReadonlyArray<OpId> => {
  const isCurrent = onCurrentLine(line)
  return Arr.map(
    Arr.filter(
      line.attempts,
      (attempt) =>
        !isUnfinished(attempt) &&
        !isWithdrawn(line, attempt.opId) &&
        !isCurrent(attempt.opId),
    ),
    (attempt) => attempt.opId,
  )
}

/**
 * The corrections counted toward the limit (dogfood-8b owner ruling 3):
 * every corrector attempt on the current line, every unfinished one not
 * withdrawn (the stricter reading), and every one a `BackedUp` whose
 * request set `keepCount` superseded first; a withdrawn attempt never
 * counts, so a correction ended and retried counts once. Each attempt
 * counts at most once.
 */
export const correctionsCounted = (line: SessionLine): number => {
  const isCurrent = onCurrentLine(line)
  return Arr.length(
    Arr.filter(
      line.attempts,
      (attempt) =>
        attempt.role === Roles.Corrector &&
        !isWithdrawn(line, attempt.opId) &&
        (isCurrent(attempt.opId) ||
          isUnfinished(attempt) ||
          Arr.contains(line.keptCounted, attempt.opId)),
    ),
  )
}

/**
 * The reviewed tree (dogfood-8b owner ruling 3): the tree of an unfinished
 * review launched from the position and not withdrawn, if one runs or
 * was ended; otherwise of the nearest review at or before the position on
 * the current line; none when there is no such review. One rule for the
 * plain fold, `StepRetried` and `BackedUp` (second review, finding 1).
 */
export const reviewedTreeOf = (line: SessionLine): Option.Option<Revision> =>
  Option.match(launchedReview(line), {
    onSome: (review) => review.tree,
    onNone: () =>
      Option.flatMap(
        Arr.findLast(
          Arr.getSomes(
            Arr.map(currentLine(line), (opId) => attemptOf(line, opId)),
          ),
          (attempt) => attempt.role === Roles.Reviewer,
        ),
        (review) => review.tree,
      ),
  })

/** The latest unfinished review launched from the position that is not withdrawn. */
const launchedReview = (line: SessionLine): Option.Option<LineAttempt> =>
  Arr.findLast(
    line.attempts,
    (attempt) =>
      attempt.role === Roles.Reviewer &&
      isUnfinished(attempt) &&
      !isWithdrawn(line, attempt.opId) &&
      samePoint(attempt.parent, line.position),
  )

/** Whether two points of the line are the same: both the open, or the same attempt. */
const samePoint = (
  one: Option.Option<OpId>,
  other: Option.Option<OpId>,
): boolean =>
  Option.match(one, {
    onNone: () => Option.isNone(other),
    onSome: (opId) => Option.contains(other, opId),
  })

/**
 * The back-up targets (v0.2.0 design, "Back-up"; second review, findings 2
 * and 8): the open, then every usable finished attempt on the current
 * line, oldest first. A superseded, withdrawn, unfinished or unusable
 * attempt is never one.
 */
export const backUpTargets = (line: SessionLine): ReadonlyArray<BackUpTarget> =>
  Arr.prepend(
    Arr.map(
      Arr.filter(
        Arr.getSomes(
          Arr.map(currentLine(line), (opId) => attemptOf(line, opId)),
        ),
        isUsable,
      ),
      (attempt): BackUpTarget => new BackUpToAttempt({ opId: attempt.opId }),
    ),
    new BackUpToOpen(),
  )

/**
 * The line as status shows it (dogfood-8b, "Status"): the position, every
 * attempt in log order with its parent and where it stands, and the
 * corrections counted beside the session's `limit`.
 */
export const lineReport = (line: SessionLine, limit: number): LineReport => {
  const isCurrent = onCurrentLine(line)
  return {
    position: line.position,
    attempts: Arr.map(line.attempts, (attempt) => ({
      opId: attempt.opId,
      parent: attempt.parent,
      standing: standingOf(line, isCurrent, attempt),
    })),
    corrections: correctionsCounted(line),
    limit,
  }
}

/**
 * Where one attempt stands: withdrawn, unfinished, on the current line
 * (`isCurrent`, computed once for the report), or superseded.
 */
const standingOf = (
  line: SessionLine,
  isCurrent: (opId: OpId) => boolean,
  attempt: LineAttempt,
): LineStanding =>
  isWithdrawn(line, attempt.opId)
    ? new Withdrawn()
    : isUnfinished(attempt)
      ? new Unfinished()
      : isCurrent(attempt.opId)
        ? new OnCurrentLine()
        : new Superseded()

/** Whether a finished attempt's outcome lets the session go on from it. */
const isUsable = (attempt: LineAttempt): boolean =>
  Option.exists(attempt.outcome, (outcome) => usable(attempt.role, outcome))
