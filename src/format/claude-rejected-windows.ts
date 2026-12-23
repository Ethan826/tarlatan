// The windows Claude's usage limit rejected in one run (dogfood-13 owner
// ruling 2). A run cut off by the limit reports a `rate_limit_event` whose
// `unifiedWindows` mark the exhausted window `rejected`, then its final
// `result`. Only the last `rate_limit_event` before the last `result` line
// counts: an earlier rejection that a later event reports allowed is over.
// A window is read by its `status` alone, independently of `utilization`,
// and wire names outside `wireWindow` are ignored. A `rate_limit_event`
// that does not decode is still the last event when it comes last, and it
// contributes no window; it is not a malformed line, since classification
// reads malformed lines through `claudeStreamEvent`, which stays
// results-only. The reader takes the stream's lines as the event
// envelopes `stream-line.ts` parsed once, and decodes only the chosen
// event's value.
import { Array as Arr, Option, pipe, Record, Result, Schema } from "effect"
import type { Window } from "../domain/window.ts"
import {
  ClaudeEventTypes,
  type ClaudeRateLimitEvent,
  type ClaudeRateLimitInfo,
  decodeClaudeRateLimitEvent,
  wireWindow,
} from "./claude.ts"
import type { EventEnvelope } from "./stream-line.ts"

/** The `status` of a `unifiedWindows` entry whose window refused the run. */
const rejectedStatus = "rejected"

/**
 * A window entry's status alone, so that a utilization out of range does not
 * hide it.
 */
const WindowStatus = Schema.Struct({ status: Schema.String })

/**
 * The rejected windows of the last `rate_limit_event` before the last
 * `result` event among `events`, the stream's lines parsed as event
 * envelopes, in order; listed in `wireWindow` order (five-hour, then
 * weekly). Empty when the stream has no `result` event, no
 * `rate_limit_event` before it, or when that event does not decode or
 * rejects no tracked window. A `result` event counts whether or not it
 * decodes.
 */
export const claudeRejectedWindows = (
  events: ReadonlyArray<EventEnvelope>,
): ReadonlyArray<Window> =>
  Option.match(lastRateLimitEvent(events), {
    onNone: noWindows,
    onSome: rejectedIn,
  })

const decodeWindowStatus = Schema.decodeUnknownOption(WindowStatus)

/** No rejected window. */
const noWindows = (): ReadonlyArray<Window> => Arr.empty()

/**
 * The last `rate_limit_event` before the last `result` event; none when either
 * is missing.
 */
const lastRateLimitEvent = (
  events: ReadonlyArray<EventEnvelope>,
): Option.Option<EventEnvelope> => {
  const rateLimitEventBefore = (resultIndex: number) =>
    Arr.findLast(
      Arr.take(events, resultIndex),
      isOfType(ClaudeEventTypes.RateLimitEvent),
    )
  return Option.flatMap(
    Arr.findLastIndex(events, isOfType(ClaudeEventTypes.Result)),
    rateLimitEventBefore,
  )
}

/** Whether an event's `type` is `type`. */
const isOfType =
  (type: string) =>
  (event: EventEnvelope): boolean =>
    event.type === type

/**
 * The rejected tracked windows of a `rate_limit_event`; none when it does not
 * decode.
 */
const rejectedIn = (event: EventEnvelope): ReadonlyArray<Window> => {
  const decoded = Result.getSuccess(decodeClaudeRateLimitEvent(event.value))
  const windows = Option.getOrElse(
    Option.flatMap(decoded, unifiedWindowsOf),
    noEntries,
  )
  const isRejected = ([wire]: readonly [string, Window]) =>
    isRejectedIn(windows, wire)
  return Arr.map(Arr.filter(wireWindow, isRejected), windowOf)
}

/** An empty `unifiedWindows`. */
const noEntries = (): Record.ReadonlyRecord<string, unknown> => ({})

/**
 * An event's `unifiedWindows`; none when it has no `rate_limit_info` or no
 * windows.
 */
const unifiedWindowsOf = (event: ClaudeRateLimitEvent) => {
  const windowsOf = (info: ClaudeRateLimitInfo) =>
    Option.fromNullishOr(info.unifiedWindows)
  return Option.flatMap(Option.fromNullishOr(event.rate_limit_info), windowsOf)
}

/** The window a wire pair names. */
const windowOf = ([, window]: readonly [string, Window]): Window => window

/**
 * Whether the entry named `wire` is present with status `rejected`, whatever
 * its other fields.
 */
const isRejectedIn = (
  windows: Record.ReadonlyRecord<string, unknown>,
  wire: string,
): boolean =>
  pipe(
    Record.get(windows, wire),
    Option.flatMap(decodeWindowStatus),
    Option.exists(hasRejectedStatus),
  )

/** Whether a window entry's status is `rejected`. */
const hasRejectedStatus = (entry: { readonly status: string }): boolean =>
  entry.status === rejectedStatus
