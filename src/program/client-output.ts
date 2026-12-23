// A client's stdout lines decoded for classification (plan "Outcomes and
// usable attempts"; review items B13, M05 and R04): each line is read with
// Format's stream-line reader. An event type that bears no outcome is
// passed over; an outcome-bearing event is decoded; and a line that is
// not UTF-8, is not JSON, is not an event object, or is an
// outcome-bearing event that does not decode is kept as malformed, which
// classification makes `Unclassified`. An absent result is itself
// `Unclassified`. Text read from a file's bytes is strict UTF-8 too:
// bytes that are not UTF-8 never become U+FFFD.
import {
  Array as Arr,
  Effect,
  Option,
  Result,
  Stream,
  String as Str,
} from "effect"
import type { StdoutLine, UndecodableLine } from "../domain/process.ts"
import { claudeStreamEvent, resultText } from "../format/claude.ts"
import { claudeRejectedWindows } from "../format/claude-rejected-windows.ts"
import {
  codexStreamEvent,
  reportsCompletedTurn,
  reportsFailedTurn,
  reportsUsageLimit,
} from "../format/codex.ts"
import { codexFailureOf } from "../format/codex-failure.ts"
import {
  type EventEnvelope,
  eventEnvelope,
  type StreamLine,
} from "../format/stream-line.ts"
import { ClaudeDecoded, CodexDecoded } from "../features/step-outcome.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { FileNotUtf8 } from "./session-errors.ts"

/** A stdout line parsed once as an event envelope, or why it is malformed. */
type ParsedLine = Result.Result<EventEnvelope, string>

/**
 * Claude's stream-json lines as classification reads them: the last
 * `result` event, the malformed lines, and the windows the last
 * `rate_limit_event` before the last `result` rejected (dogfood-13). Each
 * line is parsed once, and both readers take the same envelopes. A line
 * that is not UTF-8, not JSON or not an event object is malformed and
 * gives no window.
 */
export const claudeDecoded = (
  lines: ReadonlyArray<StdoutLine>,
): ClaudeDecoded => {
  const envelopes = envelopesOf(lines)
  const [malformed, events] = separated(envelopes, claudeStreamEvent)
  const rejectedWindows = claudeRejectedWindows(
    Arr.getSomes(Arr.map(envelopes, Result.getSuccess)),
  )
  return new ClaudeDecoded({
    result: Arr.last(events),
    malformed,
    rejectedWindows,
  })
}

/**
 * Claude's handoff (plan "Events", `ReportRecorded`): the final message
 * of the last `result` event that decodes, as UTF-8 bytes; empty when
 * the stream holds no such result or the result no message.
 */
export const claudeHandoff = (lines: ReadonlyArray<StdoutLine>) =>
  utf8Bytes(
    Option.getOrElse(
      Option.flatMap(
        Arr.last(separated(envelopesOf(lines), claudeStreamEvent)[1]),
        resultText,
      ),
      () => Str.empty,
    ),
  )

/**
 * Codex's `--json` lines as classification reads them: whether an event
 * reports a completed turn, a failed turn or the usage limit (dogfood-25
 * owner ruling 11), each failure event in order as Format reads it, from
 * which Features judges a refused model (dogfood-31 ruling 6; review
 * mxfj0i23 F2), and the malformed lines.
 */
export const codexDecoded = (
  lines: ReadonlyArray<StdoutLine>,
): CodexDecoded => {
  const [malformed, events] = separated(envelopesOf(lines), codexStreamEvent)
  return new CodexDecoded({
    turnCompleted: Arr.some(events, reportsCompletedTurn),
    turnFailed: Arr.some(events, reportsFailedTurn),
    usageLimitReported: Arr.some(events, reportsUsageLimit),
    failures: Arr.getSomes(Arr.map(events, codexFailureOf)),
    malformed,
  })
}

/**
 * What the owner sees for a stdout line: its text, or a notice when it is
 * not UTF-8; a task review shows its lines through it too.
 */
export const shown = (line: StdoutLine): string =>
  Result.getOrElse(line, undecodableNotice)

/** UTF-8 text as bytes, for a file built from text. */
export const utf8Bytes = (text: string) =>
  Stream.runFold(
    Stream.encodeText(Stream.make(text)),
    () => new Uint8Array(),
    concatenated,
  )

/**
 * The bytes of the file at `path` as strict UTF-8 text (review finding
 * R04); fails with {@link FileNotUtf8} when they are not UTF-8. A leading
 * byte order mark is kept as U+FEFF. Every file tarlatan reads as text
 * goes through it, the configuration and the target binding included
 * (focused review finding 3); none is read with U+FFFD in place of bytes
 * that are not UTF-8.
 */
export const strictText = (path: string, bytes: Uint8Array) =>
  Effect.fromOption(strictUtf8(bytes), () => new FileNotUtf8({ path }))

/**
 * Each stdout line parsed once; one that is not UTF-8, not JSON or not an event
 * object fails with its reason.
 */
const envelopesOf = (
  lines: ReadonlyArray<StdoutLine>,
): ReadonlyArray<ParsedLine> => {
  const parsed = (line: StdoutLine): ParsedLine =>
    Result.match(line, { onSuccess: eventEnvelope, onFailure: undecodable })
  return Arr.map(lines, parsed)
}

/**
 * Each envelope read: the malformed lines' reasons, and the outcome-bearing
 * events in order.
 */
const separated = <A>(
  envelopes: ReadonlyArray<ParsedLine>,
  read: (envelope: EventEnvelope) => StreamLine<A>,
) => {
  const readLine = (line: ParsedLine): StreamLine<A> =>
    Result.flatMap(line, read)
  const [outcomes, malformed] = Arr.separate(Arr.map(envelopes, readLine))
  return [malformed, Arr.getSomes(outcomes)] as const
}

/** A stdout line that is not UTF-8, read as malformed. */
const undecodable = (line: UndecodableLine): ParsedLine =>
  Result.fail(`a line of ${String(line.byteLength)} bytes is not valid UTF-8`)

/** Two byte arrays, one after the other. */
const concatenated = (left: Uint8Array, right: Uint8Array): Uint8Array => {
  const joined = new Uint8Array(left.byteLength + right.byteLength)
  joined.set(left)
  joined.set(right, left.byteLength)
  return joined
}

/**
 * The notice shown in place of a stdout line that is not UTF-8; the raw
 * file keeps its bytes.
 */
const undecodableNotice = (line: UndecodableLine): string =>
  Str.ReducerConcat.combineAll([
    `[tarlatan: a line of ${String(line.byteLength)} bytes is not valid `,
    "UTF-8; the raw file keeps it]",
  ])
