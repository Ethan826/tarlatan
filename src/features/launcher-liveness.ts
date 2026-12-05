// Whether a UTC process listing shows a recorded launcher alive
// (dogfood-21 owner ruling 2; coordinator plumbing design, section 2). A
// pid alone does not identify a process, since the system reuses ids, so
// the start must match too, within `startTimeSlackSeconds` in either
// direction because procps derives `lstart` from the boot time, which
// moves when the clock is stepped. A launcher that exited but that its
// parent has not reaped is still listed with its pid and start, as a
// zombie, so a state beginning with `Z` is gone: waiting on it could last
// as long as its parent never reaps it (design, oracle 2).
import { Array as Arr, Number, String } from "effect"
import {
  type RecordedLauncher,
  startTimeSlackSeconds,
  type TimedProcess,
} from "../domain/launcher.ts"

/** The first letter of a zombie's state in the `STAT` column. */
const zombieStatePrefix = "Z"

/**
 * Whether `rows` hold the recorded launcher alive: a row with its pid,
 * whose start is within {@link startTimeSlackSeconds} of the recorded
 * one, inclusive, earlier or later, and whose state does not begin with
 * `Z`.
 */
export const launcherAlive = (
  launcher: RecordedLauncher,
  rows: ReadonlyArray<TimedProcess>,
): boolean => Arr.some(rows, isLauncher(launcher))

/** Whether one row is the launcher, alive. */
const isLauncher =
  (launcher: RecordedLauncher) =>
  (row: TimedProcess): boolean =>
    row.pid === launcher.pid &&
    startWithinSlack(launcher.startedAt, row.startedAt) &&
    !String.startsWith(zombieStatePrefix)(row.state)

/** Whether a listed start is within the slack of the recorded one. */
const startWithinSlack = (recorded: number, listed: number): boolean =>
  Number.between(listed, {
    minimum: recorded - startTimeSlackSeconds,
    maximum: recorded + startTimeSlackSeconds,
  })
