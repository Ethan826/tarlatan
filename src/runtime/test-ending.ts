// What a `tl-test` run has learned of its own end, and how that becomes a
// verdict (C7): the first end reported, the limit's SIGTERM, the first
// interruption and the holder's exit, each kept as events arrive. It is
// pure, so it stands apart from the signaling in test-lifecycle.ts.
import { Match, Option } from "effect"
import {
  type CommandEnd,
  type EndedRun,
  RunEnded,
  RunGroupSurvived,
  RunHolderDied,
  RunStoppedAtLimit,
  RunStoppedForInterruption,
} from "../domain/test-holder.ts"
import type { RunEvent, RunTiming } from "./test-events.ts"

/**
 * What the run has learned so far: the first end reported and when it
 * arrived (milliseconds), whether the limit's SIGTERM was sent (none
 * before the limit), the first interruption, and whether the channel
 * closed and the holder exited.
 */
export interface Ending {
  readonly end: Option.Option<CommandEnd>
  readonly endedAt: number
  readonly limitSent: Option.Option<boolean>
  readonly interruption: Option.Option<string>
  readonly channelClosed: boolean
  readonly holderExited: boolean
}

/**
 * How the run ended, from what it learned (C7). Without the holder's exit
 * the group may be alive: {@link RunGroupSurvived}. Otherwise the first
 * end reported, then the limit, then the interruption, then the holder's
 * death with no report.
 */
export const endedRun = (timing: RunTiming, ending: Ending): EndedRun =>
  !ending.holderExited
    ? new RunGroupSurvived()
    : Option.match(ending.end, {
        onSome: (end): EndedRun =>
          new RunEnded({
            end,
            limitSignalFirst: Option.getOrElse(ending.limitSent, () => false),
            elapsedMillis: ending.endedAt - timing.startedAt,
          }),
        onNone: () => withoutEnd(ending),
      })

/** What one event, arriving at `now`, adds to what the run learned. */
export const recorded = (
  ending: Ending,
  event: RunEvent,
  now: number,
): Ending =>
  Match.valueTags(event, {
    CommandExited: (end) => withEnd(ending, end, now),
    CommandSignaled: (end) => withEnd(ending, end, now),
    InterruptReceived: (interrupt) => ({
      ...ending,
      interruption: Option.orElseSome(
        ending.interruption,
        () => interrupt.signal,
      ),
    }),
    ChannelClosed: () => ({ ...ending, channelClosed: true }),
    HolderExited: () => ({ ...ending, holderExited: true }),
    CommandStarted: () => ending,
    CommandUnstarted: () => ending,
    HolderUnspawned: () => ending,
  })

/**
 * What the run learned, with `end` as the end if none was reported before,
 * arrived at `now`.
 */
export const withEnd = (
  ending: Ending,
  end: CommandEnd,
  now: number,
): Ending =>
  Option.isSome(ending.end)
    ? ending
    : { ...ending, end: Option.some(end), endedAt: now }

/**
 * Whether the holder is gone or going: its channel closed or its exit was
 * reported. No signal may follow.
 */
export const holderGone = (ending: Ending): boolean =>
  ending.channelClosed || ending.holderExited

/** Whether `after` holds the run's first interruption and `before` none. */
export const isFirstInterruption = (before: Ending, after: Ending): boolean =>
  Option.isNone(before.interruption) && Option.isSome(after.interruption)

/**
 * How a run with no end reported ended: at the limit, interrupted, or with its
 * holder dead.
 */
const withoutEnd = (ending: Ending): EndedRun =>
  Option.getOrElse(
    Option.orElse(
      Option.map(
        ending.limitSent,
        (sent): EndedRun => new RunStoppedAtLimit({ limitSignalSent: sent }),
      ),
      () =>
        Option.map(
          ending.interruption,
          (signal): EndedRun => new RunStoppedForInterruption({ signal }),
        ),
    ),
    (): EndedRun => new RunHolderDied(),
  )

/** Nothing learned yet. */
export const nothingYet: Ending = {
  end: Option.none(),
  endedAt: 0,
  limitSent: Option.none(),
  interruption: Option.none(),
  channelClosed: false,
  holderExited: false,
}
