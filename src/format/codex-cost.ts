// Codex's cost lines (dogfood-20 owner rulings 2 and 3; coordinator
// plumbing design, section 3): the `usage` of each `{"type":
// "turn.completed"}` line of the published raw file. A line is a completed
// turn when it is a JSON object whose `type` is `turn.completed`; each token
// field of its `usage` is then validated on its own, so a missing or invalid
// field is absent and never drops the turn or its other fields.
import { Array as Arr, Option, pipe, Record, Schema } from "effect"
import { type CodexTokens, TokenCount } from "../domain/step-cost.ts"
import { CodexEventTypes } from "./codex.ts"
import {
  type CostLine,
  costLines,
  positiveZero,
  type StrictUtf8,
} from "./cost-lines.ts"

/** Codex's own names for a turn's usage and its token fields. */
const CodexCostFields = {
  Usage: "usage",
  Input: "input_tokens",
  CachedInput: "cached_input_tokens",
  CacheWrite: "cache_write_input_tokens",
  Output: "output_tokens",
  ReasoningOutput: "reasoning_output_tokens",
} as const

/** A completed turn, whatever its other fields hold. */
const TurnCompletedObject = Schema.Struct({
  type: Schema.Literal(CodexEventTypes.TurnCompleted),
})

/** A JSON object, read field by field. */
const JsonObject = Schema.Record(Schema.String, Schema.Unknown)

/** A JSON object's fields, by name. */
type Fields = Record.ReadonlyRecord<string, unknown>

const isTurnCompleted = Schema.decodeUnknownOption(TurnCompletedObject)
const decodeObject = Schema.decodeUnknownOption(JsonObject)
const decodeTokenCount = Schema.decodeUnknownOption(TokenCount)

/** A token count, negative zero recorded as 0 (see cost-lines.ts). */
const decodeTokens = (value: unknown): Option.Option<number> =>
  Option.map(decodeTokenCount(value), positiveZero)

/**
 * The token counts of each completed turn of a Codex raw file, in order, one
 * per `turn.completed` line that decoded; a turn whose `usage` is missing or
 * not an object has every count absent.
 */
export const codexCostTurns =
  (utf8: StrictUtf8) =>
  (bytes: Uint8Array): ReadonlyArray<CodexTokens> =>
    Arr.getSomes(Arr.map(costLines(utf8)(bytes), turnTokensOf))

/** A line's token counts when it is a completed turn. */
const turnTokensOf = (line: CostLine): Option.Option<CodexTokens> =>
  pipe(line, Option.filter(isCompletedTurn), Option.map(tokensOf))

/** Whether a JSON value is a `turn.completed` object. */
const isCompletedTurn = (value: unknown): boolean =>
  Option.isSome(isTurnCompleted(value))

/** No fields: the usage of a turn whose `usage` is not an object. */
const noFields = (): Fields => ({})

/** A completed turn's token counts, each decoded on its own. */
const tokensOf = (turn: unknown): CodexTokens => {
  const usage = pipe(
    decodeObject(turn),
    Option.flatMap(Record.get(CodexCostFields.Usage)),
    Option.flatMap(decodeObject),
    Option.getOrElse(noFields),
  )
  const tokens = (name: string) =>
    Option.flatMap(Record.get(usage, name), decodeTokens)
  return {
    input_tokens: tokens(CodexCostFields.Input),
    cached_input_tokens: tokens(CodexCostFields.CachedInput),
    cache_write_input_tokens: tokens(CodexCostFields.CacheWrite),
    output_tokens: tokens(CodexCostFields.Output),
    reasoning_output_tokens: tokens(CodexCostFields.ReasoningOutput),
  }
}
