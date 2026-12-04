// One line of a client's JSON event stream, as classification reads it
// (review item B13). Each vendor's stream carries many event types that
// say nothing about how the run ended, such as Claude's `assistant` and
// `user` messages or Codex's `item.*` events; they are passed over. The
// event types that bear the outcome must decode, and a line that is not
// JSON, or not an object with a string `type`, is malformed. A malformed
// line is reported, never skipped, so that classification can make the
// attempt close-only rather than read a success around it. A line is
// parsed once, as an `EventEnvelope`, so another reader of the same
// stream (Claude's rejected windows, dogfood-13) decodes from the
// envelope rather than parse the line again.
import { Array as Arr, Option, Result, Schema } from "effect"

/**
 * A stream line read: an outcome-bearing event (`Success(Some)`), an
 * event of a type that bears no outcome (`Success(None)`), or why the
 * line is malformed (`Failure`).
 */
export type StreamLine<A> = Result.Result<Option.Option<A>, string>

/**
 * A stream line parsed once: the line's text, its event `type`, and the
 * whole parsed JSON value, which each reader decodes as the event it
 * needs (dogfood-13), so no line is parsed twice.
 */
export interface EventEnvelope {
  readonly line: string
  readonly type: string
  readonly value: unknown
}

/** The one field every event object of either stream has. */
const EventObject = Schema.Struct({ type: Schema.String })

/**
 * Parses one stream line as an event object; fails, with a reason that
 * names the line, when it is not JSON or not an object with a string
 * `type`.
 */
export const eventEnvelope = (
  line: string,
): Result.Result<EventEnvelope, string> =>
  Result.mapError(
    Result.gen(function* () {
      const value = yield* Result.mapError(decodeJson(line), messageOf)
      const event = yield* Result.mapError(decodeEventObject(value), messageOf)
      return { line, type: event.type, value }
    }),
    namingLine(line),
  )

/**
 * Reads one parsed event of a stream whose events of the types in
 * `outcomeTypes` decode with `decode`; see {@link StreamLine}. A failure's
 * reason names the line.
 */
export const streamEventWith =
  <A>(
    outcomeTypes: ReadonlyArray<string>,
    decode: (value: unknown) => Result.Result<A, { readonly message: string }>,
  ) =>
  (envelope: EventEnvelope): StreamLine<A> =>
    Arr.contains(outcomeTypes, envelope.type)
      ? outcomeIn(envelope, decode)
      : Result.succeed(Option.none<A>())

/**
 * Reads one line of a stream whose events of the types in `outcomeTypes`
 * decode with `decode`: {@link eventEnvelope}, then
 * {@link streamEventWith}. Each failure's reason names the line.
 */
export const streamLineWith =
  <A>(
    outcomeTypes: ReadonlyArray<string>,
    decode: (value: unknown) => Result.Result<A, { readonly message: string }>,
  ) =>
  (line: string): StreamLine<A> =>
    Result.flatMap(eventEnvelope(line), streamEventWith(outcomeTypes, decode))

const decodeJson = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Unknown),
)
const decodeEventObject = Schema.decodeUnknownResult(EventObject)

/**
 * An outcome-bearing event decoded with `decode`; a failure's reason names the
 * line.
 */
const outcomeIn = <A>(
  envelope: EventEnvelope,
  decode: (value: unknown) => Result.Result<A, { readonly message: string }>,
): StreamLine<A> => {
  const reasonOf = (issue: { readonly message: string }) =>
    namingLine(envelope.line)(messageOf(issue))
  return Result.map(
    Result.mapError(decode(envelope.value), reasonOf),
    Option.some,
  )
}

/** A failure's reason followed by the line it is about. */
const namingLine =
  (line: string) =>
  (reason: string): string =>
    `${reason}: ${line}`

/** A decoding issue's message. */
const messageOf = (issue: { readonly message: string }): string => issue.message
