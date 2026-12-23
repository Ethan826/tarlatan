// The handlers of the holder's report channel, fd 3: each report line
// decoded and put on the run's queue, and the channel's close. They name
// no process module, so they stand apart from test-group.ts, which
// attaches them to the channel.
import { Array as Arr, MutableRef, Queue, Result, String } from "effect"
import {
  ChannelClosed,
  completeLines,
  reportIn,
  type RunEvent,
} from "./test-events.ts"

/**
 * The channel's `data` handler: collects the text into whole lines and puts
 * each report on the queue.
 */
export const channelData = (events: Queue.Queue<RunEvent>) => {
  const pending = MutableRef.make(String.empty)
  return (chunk: string): void => {
    Arr.forEach(completeLines(pending, chunk), offerReport(events))
  }
}

/** The channel's `close` handler: puts {@link ChannelClosed} on the queue. */
export const channelClosed = (events: Queue.Queue<RunEvent>) => (): void => {
  Queue.offerUnsafe(events, new ChannelClosed())
}

/** An error on the channel is followed by its close, which the run handles. */
export const ignoreChannelError = (): void => undefined

/**
 * Puts one line on the queue when it decodes as a holder report; any other line
 * is ignored.
 */
const offerReport = (events: Queue.Queue<RunEvent>) => (line: string) => {
  const report = reportIn(line)
  if (Result.isSuccess(report)) Queue.offerUnsafe(events, report.success)
}
