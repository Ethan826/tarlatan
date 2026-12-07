// The gate review (client selection design, "The policy" and "The gate at
// close"; dogfood-23 owner rulings 2 and 22): which reviews are gate
// reviews, and which one stands on the session's current line. Read from
// the line, so a review a back-up passed over or a retry withdrew never
// counts (design C6, C7).
import { Array as Arr, Option } from "effect"
import type { ReviewSchedule } from "../domain/client-policy.ts"
import type { OpId } from "../domain/ids.ts"
import { type ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import { Roles } from "../domain/roles.ts"
import type { OpenSession, SessionAttempt } from "../domain/session-state.ts"
import { reviewPasses } from "./session-phases.ts"
import type { SessionLine } from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"
import { usable } from "./step-outcome.ts"

/**
 * The scope review `attempt` recorded: its `ReviewScoped`'s, and whole for
 * a review with none, which every review before dogfood-23 was.
 */
export const scopeOf = (attempt: SessionAttempt): ReviewScope =>
  Option.match(attempt.scope, {
    onNone: () => ReviewScopes.Whole,
    onSome: (scoped) => scoped.scope,
  })

/**
 * Whether `attempt` is a gate review under `policy`: a review by the
 * policy's gate client of the whole tree (design, "The policy"). Its
 * outcome is not judged here.
 */
export const isGateReview = (
  policy: ReviewSchedule,
  attempt: SessionAttempt,
): boolean =>
  attempt.intent.step.role === Roles.Reviewer &&
  attempt.intent.client === policy.gate &&
  scopeOf(attempt) === ReviewScopes.Whole

/**
 * The gate review that stands on `line` (dogfood-23 owner rulings 2 and
 * 22): of the gate reviews on the current line that pass
 * ({@link features/session-phases!reviewPasses}) with no usable correction
 * after them on the line, the latest; none when there is none. A logged
 * change, an overrule or a later review does not unseat a gate review;
 * only a usable correction does.
 */
export const standingGateOf = (
  policy: ReviewSchedule,
  session: OpenSession,
  line: SessionLine,
): Option.Option<OpId> =>
  Option.map(
    Arr.findLast(
      afterLastCorrection(lineAttempts(session, line)),
      (attempt) =>
        isGateReview(policy, attempt) && reviewPasses(session, attempt),
    ),
    (gate) => gate.intent.opId,
  )

/** The session's attempts on the current line of `line`, oldest first. */
export const lineAttempts = (
  session: OpenSession,
  line: SessionLine,
): ReadonlyArray<SessionAttempt> =>
  Arr.getSomes(
    Arr.map(currentLine(line), (opId) =>
      Arr.findFirst(
        session.attempts,
        (attempt) => attempt.intent.opId === opId,
      ),
    ),
  )

/** The attempts after the last usable correction among them; all with none. */
const afterLastCorrection = (
  attempts: ReadonlyArray<SessionAttempt>,
): ReadonlyArray<SessionAttempt> =>
  Option.match(Arr.findLastIndex(attempts, isUsableCorrection), {
    onNone: () => attempts,
    onSome: (index) => Arr.drop(attempts, index + 1),
  })

/** Whether `attempt` is a correction that finished usable. */
export const isUsableCorrection = (attempt: SessionAttempt): boolean =>
  attempt.intent.step.role === Roles.Corrector &&
  Option.exists(attempt.finished, (finish) =>
    usable(Roles.Corrector, finish.outcome),
  )
