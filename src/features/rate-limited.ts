// A session stopped by a client's usage limit, as status shows it: Claude's
// (dogfood-13 owner ruling 4), and since dogfood-25 Codex's, with no window
// (owner ruling 11). The way on is `back-up` to the step before the cut-off
// attempt: it restores the cut-off attempt's start, so a change logged
// before that attempt survives (owner ruling 4; `backUpKept`), and,
// without `--keep-count`, refunds a correction, so the round can run again
// once the window resets. No rule changes here: the target is the one the
// line's back-up targets already hold for that position, and nothing is
// appended. This module selects the typed target; Format's
// `back-up-command.ts` spells it as the command. Quota holds for a
// rate-limited outcome are not written yet (the Features README records
// the deferral).
import { Array as Arr, Option, Schema } from "effect"
import { RateLimited } from "../domain/outcomes.ts"
import type { RateLimitedAttempt } from "../domain/rate-limited-attempt.ts"
import { BackUpToOpen, type BackUpTarget } from "../domain/session-commands.ts"
import { backUpTargets } from "./session-line-targets.ts"
import { type LineAttempt, type SessionLine } from "./session-line-model.ts"

/**
 * The rate-limited attempt status reports for `line`: its last attempt
 * when that attempt finished `RateLimited` and the line's position is
 * still on it, with its role, the rejected windows and the latest back-up
 * target (the preceding step, or the open). None otherwise, so a later
 * attempt, a back-up or a retry clears it.
 */
export const rateLimitedAt = (
  line: SessionLine,
): Option.Option<RateLimitedAttempt> => {
  const reportOf = (attempt: LineAttempt) => rateLimitedReport(line, attempt)
  return Option.flatMap(
    Option.filter(Arr.last(line.attempts), standsOn(line)),
    reportOf,
  )
}

/** Whether the line's position is `attempt`. */
const standsOn =
  (line: SessionLine) =>
  (attempt: LineAttempt): boolean =>
    Option.contains(line.position, attempt.opId)

/**
 * The report for `attempt` when its outcome is `RateLimited`; none for any
 * other outcome or none yet.
 */
const rateLimitedReport = (
  line: SessionLine,
  attempt: LineAttempt,
): Option.Option<RateLimitedAttempt> => {
  const reportWith = (outcome: RateLimited): RateLimitedAttempt => ({
    opId: attempt.opId,
    role: attempt.role,
    windows: outcome.windows,
    target: latestTarget(line),
  })
  return Option.map(
    Option.filter(attempt.outcome, Schema.is(RateLimited)),
    reportWith,
  )
}

/**
 * The line's latest back-up target: the last usable attempt on the current
 * line, or the open.
 */
const latestTarget = (line: SessionLine): BackUpTarget =>
  Option.getOrElse(Arr.last(backUpTargets(line)), () => new BackUpToOpen())
