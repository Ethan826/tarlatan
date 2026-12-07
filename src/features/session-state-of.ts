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
import { backUpTargets } from "./session-line-targets.ts"
import { lastReviewOf, reviewedTreeOf } from "./session-line-reviewed.ts"
import { standingGateOf } from "./standing-gate.ts"
import { legacyPolicy } from "../domain/client-policy.ts"
import { correctionsCounted } from "./session-line-walk.ts"
import { isWithdrawn, type SessionLine } from "./session-line-model.ts"
import { resolvedTree } from "./session-current-tree.ts"
import type { Revision } from "../domain/ids.ts"

/** The state the running fold ends in. */
export const stateOf = (running: Running): SessionState =>
  Option.match(running.open, {
    onNone: () => Option.getOrElse(running.ended, () => new NoSession()),
    onSome: openState,
  })

/**
 * An open session's state: incomplete, then rejected, then the attempt at
 * the line's position. The session's corrections, reviewed tree, last
 * review, standing gate and
 * back-up targets are the line's (dogfood-8c owner ruling 4: the rules
 * read the targets from the state); a withdrawn attempt is never
 * incomplete.
 */
const openState = (open: OpenRunning): SessionState => {
  const session = withStandingGate(
    {
      ...open.session,
      corrections: correctionsCounted(open.line),
      reviewedTree: reviewedTreeOf(open.line),
      currentTree: Option.none(),
      backUpTargets: backUpTargets(open.line),
      lastReview: lastReviewOf(open.line),
    },
    open.line,
  )
  const incomplete = Arr.filter(
    session.attempts,
    (attempt) =>
      isIncomplete(attempt) && !isWithdrawn(open.line, attempt.intent.opId),
  )
  return Arr.isReadonlyArrayNonEmpty(incomplete)
    ? incompleteState(session, incomplete)
    : Option.match(open.rejected, {
        onSome: (fromOpId) => new Rejected({ session, fromOpId }),
        onNone: () => positionState(session, open.line, resolvedTree(open)),
      })
}

/**
 * `session` with the gate review standing on `line` under the legacy plain
 * map, the only policy until slice 2 (dogfood-23 owner rulings 1 and 2).
 */
const withStandingGate = (
  session: OpenSession,
  line: SessionLine,
): OpenSession => ({
  ...session,
  standingGate: standingGateOf(legacyPolicy, session, line),
})

/** Interrupted when the owner attested every incomplete attempt. */
const incompleteState = (
  session: OpenSession,
  incomplete: ReadonlyArray<SessionAttempt>,
): SessionState =>
  Arr.every(incomplete, (attempt) => Option.isSome(attempt.endedByOwner))
    ? new Interrupted({ session, incomplete })
    : new AttemptIncomplete({ session, incomplete })

/**
 * Awaiting a handoff after the attempt at the line's position, or open
 * with no attempt when the position is the open (dogfood-8b owner ruling
 * 4: the position, not the last attempt in the log). The current tree
 * `current` shows in `OpenNoAttempt` and in a usable `AwaitingHandoff`
 * only (dogfood-22 owner ruling 4).
 */
const positionState = (
  session: OpenSession,
  line: SessionLine,
  current: Option.Option<Revision>,
): SessionState =>
  Option.getOrElse(
    Option.flatMap(
      Option.flatMap(line.position, (opId) =>
        Arr.findFirst(
          session.attempts,
          (attempt) => attempt.intent.opId === opId,
        ),
      ),
      awaitedAfter(session, current),
    ),
    (): SessionState =>
      new OpenNoAttempt({ session: { ...session, currentTree: current } }),
  )

/**
 * The handoff awaited after a finished attempt, with the current tree
 * `current` when its outcome is usable.
 */
const awaitedAfter =
  (session: OpenSession, current: Option.Option<Revision>) =>
  (attempt: SessionAttempt) =>
    Option.map(attempt.finished, (finish) => {
      const role = attempt.intent.step.role
      const isUsable = usable(role, finish.outcome)
      return new AwaitingHandoff({
        session: isUsable ? { ...session, currentTree: current } : session,
        opId: attempt.intent.opId,
        role,
        outcome: finish.outcome,
        usable: isUsable,
      })
    })
