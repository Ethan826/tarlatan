// The state a finished fold ends in: no session, an ended one, or the open
// one's state from its attempts and its line.
import { Array as Arr, Option } from "effect"
import {
  AttemptIncomplete,
  AwaitingHandoff,
  Interrupted,
  NoSession,
  OpenNoAttempt,
  type OpenSession,
  Rejected,
  type SessionAttempt,
  type SessionState,
} from "../domain/session-state.ts"
import { isIncomplete } from "./session-attempts.ts"
import { usable } from "./step-outcome.ts"
import { type Running, type OpenRunning } from "./session-running.ts"
import { backUpTargets, reviewedTreeOf } from "./session-line-targets.ts"
import { correctionsCounted } from "./session-line-walk.ts"
import { isWithdrawn, type SessionLine } from "./session-line-model.ts"

/** The state the running fold ends in. */
export const stateOf = (running: Running): SessionState =>
  Option.match(running.open, {
    onNone: () => Option.getOrElse(running.ended, () => new NoSession()),
    onSome: openState,
  })

/**
 * An open session's state: incomplete, then rejected, then the attempt at
 * the line's position. The session's corrections, reviewed tree and
 * back-up targets are the line's (dogfood-8c owner ruling 4: the rules
 * read the targets from the state); a withdrawn attempt is never
 * incomplete.
 */
export const openState = (open: OpenRunning): SessionState => {
  const session: OpenSession = {
    ...open.session,
    corrections: correctionsCounted(open.line),
    reviewedTree: reviewedTreeOf(open.line),
    backUpTargets: backUpTargets(open.line),
  }
  const incomplete = Arr.filter(
    session.attempts,
    (attempt) =>
      isIncomplete(attempt) && !isWithdrawn(open.line, attempt.intent.opId),
  )
  return Arr.isReadonlyArrayNonEmpty(incomplete)
    ? incompleteState(session, incomplete)
    : Option.match(open.rejected, {
        onSome: (fromOpId) => new Rejected({ session, fromOpId }),
        onNone: () => positionState(session, open.line),
      })
}

/** Interrupted when the owner attested every incomplete attempt. */
export const incompleteState = (
  session: OpenSession,
  incomplete: ReadonlyArray<SessionAttempt>,
): SessionState =>
  Arr.every(incomplete, (attempt) => Option.isSome(attempt.endedByOwner))
    ? new Interrupted({ session, incomplete })
    : new AttemptIncomplete({ session, incomplete })

/**
 * Awaiting a handoff after the attempt at the line's position, or open
 * with no attempt when the position is the open (dogfood-8b owner ruling
 * 4: the position, not the last attempt in the log).
 */
export const positionState = (
  session: OpenSession,
  line: SessionLine,
): SessionState =>
  Option.getOrElse(
    Option.flatMap(
      Option.flatMap(line.position, (opId) =>
        Arr.findFirst(
          session.attempts,
          (attempt) => attempt.intent.opId === opId,
        ),
      ),
      awaitedAfter(session),
    ),
    (): SessionState => new OpenNoAttempt({ session }),
  )

/** The handoff awaited after a finished attempt. */
export const awaitedAfter =
  (session: OpenSession) => (attempt: SessionAttempt) =>
    Option.map(attempt.finished, (finish) => {
      const role = attempt.intent.step.role
      return new AwaitingHandoff({
        session,
        opId: attempt.intent.opId,
        role,
        outcome: finish.outcome,
        usable: usable(role, finish.outcome),
      })
    })
