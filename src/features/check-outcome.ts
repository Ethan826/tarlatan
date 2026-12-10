// How a check's entries end and what they make of the check (shared session
// record design, section 4; dogfood-26 ruling 4), pure: the holder's result
// as an entry's ending, whether an ending stops the entries after it, and
// the check's outcome from every ending. Program runs the entries and acts
// on these.
import { Array as Arr, Match, Option, Schema } from "effect"
import {
  type CheckEnding,
  type CheckOutcome,
  CheckNotRunReasons,
  Exited,
  Failed,
  Lost,
  NotRun,
  Passed,
  Signaled,
  TimedOut,
} from "../domain/check-endings.ts"
import type { CommandEnd, EndedRun, RunEnded } from "../domain/test-holder.ts"

/** The endings of one check: its setup's, if any, and its commands'. */
export interface CheckEndings {
  readonly setup: Option.Option<CheckEnding>
  readonly commands: ReadonlyArray<CheckEnding>
}

/**
 * An entry's ending from how its run ended (dogfood-26 ruling 4, owner
 * confirmed, amended by owner ruling R1): a reported end is `Exited` or
 * `Signaled`, except that an end the holder reports after the limit's
 * SIGTERM was sent is `TimedOut` whatever its exit, as `tl-test` reads it;
 * the limit passing with no end is
 * `TimedOut`; a holder that died, a group that survived its kill and
 * `tl`'s own interruption are `Lost`, naming the result.
 */
export const endingOfRun = (run: EndedRun): CheckEnding =>
  Match.valueTags(run, {
    RunEnded: reportedEnding,
    RunStoppedAtLimit: () => new TimedOut(),
    RunStoppedForInterruption: () => lostFor("RunStoppedForInterruption"),
    RunHolderDied: () => lostFor("RunHolderDied"),
    RunGroupSurvived: () => lostFor("RunGroupSurvived"),
  })

/**
 * Whether `ending` stops the entries after it, which are then `Skipped`
 * and run nothing (dogfood-26 ruling 4): a `Lost` entry always, a failing
 * entry when its command has `stopOnFailure`, and a failing setup.
 */
export const stopsTheRest = (
  ending: CheckEnding,
  stopOnFailure: boolean,
): boolean => Schema.is(Lost)(ending) || (stopOnFailure && !exitedZero(ending))

/**
 * The check's outcome from its endings (design section 4; dogfood-26
 * ruling 4): `NotRun(CommandLost)` when any entry is `Lost`;
 * `NotRun(SetupFailed)` when a setup did not exit 0; `Passed` when every
 * command exited 0; `Failed` otherwise, a skipped command and one that
 * timed out included. This is what `CheckEnded` records, as in 0.3.4; a
 * recorded `Failed` with a command that timed out reads `NotRun(TimedOut)`
 * (`readOutcome`, check-read-outcome.ts; dogfood-35 ruling 1). An export
 * that failed is `NotRun(ExportFailed)`, decided before any entry runs.
 */
export const checkOutcome = (endings: CheckEndings): CheckOutcome =>
  Arr.some(allEndings(endings), Schema.is(Lost))
    ? new NotRun({ reason: CheckNotRunReasons.CommandLost })
    : Option.exists(endings.setup, failedEnding)
      ? new NotRun({ reason: CheckNotRunReasons.SetupFailed })
      : Arr.every(endings.commands, exitedZero)
        ? new Passed()
        : new Failed()

/**
 * Whether a check that ended with `endings` leaves its directory for the
 * next check to remove (dogfood-26 rulings 4 and 5): when an entry was
 * `Lost`, since its group may still be in that directory; otherwise the
 * check removes it after `CheckEnded`.
 */
export const leavesDirectory = (endings: ReadonlyArray<CheckEnding>): boolean =>
  Arr.some(endings, Schema.is(Lost))

/** Whether an ending is an exit with status 0. */
export const exitedZero = (ending: CheckEnding): boolean =>
  Schema.is(Exited)(ending) && ending.code === 0

/** A lost entry, naming the holder's result `reason`. */
const lostFor = (reason: string): CheckEnding => new Lost({ reason })

/** Whether an ending is anything but an exit with status 0. */
const failedEnding = (ending: CheckEnding): boolean => !exitedZero(ending)

/** Every ending, setup's first. */
const allEndings = (endings: CheckEndings): ReadonlyArray<CheckEnding> =>
  Arr.appendAll(Option.toArray(endings.setup), endings.commands)

/** A reported end as an ending: `TimedOut` when the limit came first. */
const reportedEnding = (ended: RunEnded): CheckEnding =>
  ended.limitSignalFirst ? new TimedOut() : commandEnding(ended.end)

/** The command's own end: its exit status or its signal. */
const commandEnding = (end: CommandEnd): CheckEnding =>
  Match.valueTags(end, {
    CommandExited: (exited) => new Exited({ code: exited.code }),
    CommandSignaled: (signaled) => new Signaled({ signal: signaled.signal }),
  })
