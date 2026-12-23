// Claude's cost lines (dogfood-20 owner rulings 2 and 3; coordinator
// plumbing design, section 3): each `{"type":"result"}` line's
// `total_cost_usd` and `modelUsage`, read from the published raw file's
// lines. A line is a result when it is a JSON object whose `type` is
// `result`; each cost field is then validated on its own, so a missing or
// invalid field is absent and never drops the result or its other fields.
// `usage` is not read: the last `modelUsage` is the record that agrees with
// the dollars (design, adversarial review finding 7).
import { Array as Arr, Option, Order, pipe, Record, Schema } from "effect"
import type {
  ClaudeCostLine,
  ClaudeModelUsage,
  ClaudeResultReport,
} from "../domain/step-cost.ts"
import { Dollars, TokenCount } from "../domain/step-cost.ts"
import { ClaudeEventTypes } from "./claude.ts"
import {
  type CostLine,
  costLines,
  positiveZero,
  type StrictUtf8,
} from "./cost-lines.ts"

/** Claude's own names for a result's cost fields. */
const ClaudeCostFields = {
  TotalCost: "total_cost_usd",
  ModelUsage: "modelUsage",
  Input: "inputTokens",
  CacheRead: "cacheReadInputTokens",
  CacheCreation: "cacheCreationInputTokens",
  Output: "outputTokens",
  Thinking: "thinkingTokens",
  Cost: "costUSD",
} as const

/** A result event, whatever its other fields hold. */
const ResultObject = Schema.Struct({
  type: Schema.Literal(ClaudeEventTypes.Result),
})

/** A JSON object, read field by field. */
const JsonObject = Schema.Record(Schema.String, Schema.Unknown)

/** A JSON object's fields, by name. */
type Fields = Record.ReadonlyRecord<string, unknown>

/** One `modelUsage` entry: the model's name and its usage object. */
type ModelEntry = readonly [string, unknown]

const isResultObject = Schema.decodeUnknownOption(ResultObject)
const decodeObject = Schema.decodeUnknownOption(JsonObject)
const decodeTokenCount = Schema.decodeUnknownOption(TokenCount)
const decodeDollarAmount = Schema.decodeUnknownOption(Dollars)

/** A token count, negative zero recorded as 0 (see cost-lines.ts). */
const decodeTokens = (value: unknown): Option.Option<number> =>
  Option.map(decodeTokenCount(value), positiveZero)

/** A dollar amount, negative zero recorded as 0 (see cost-lines.ts). */
const decodeDollars = (value: unknown): Option.Option<number> =>
  Option.map(decodeDollarAmount(value), positiveZero)

/** `modelUsage` entries in code-unit order of their model names. */
const byModelName: Order.Order<ModelEntry> = Order.mapInput(
  Order.String,
  ([model]: ModelEntry) => model,
)

/**
 * The non-empty lines of a Claude raw file, each a result's report or none;
 * see {@link domain/step-cost!ClaudeCostLine}.
 */
export const claudeCostLines =
  (utf8: StrictUtf8) =>
  (bytes: Uint8Array): ReadonlyArray<ClaudeCostLine> =>
    Arr.map(costLines(utf8)(bytes), resultReportOf)

/** A line's result report, none when it is not a result object. */
const resultReportOf = (line: CostLine): ClaudeCostLine =>
  pipe(line, Option.flatMap(resultFields), Option.map(reportOf))

/** A value's fields when it is a result object. */
const resultFields = (value: unknown): Option.Option<Fields> =>
  Option.flatMap(isResultObject(value), () => decodeObject(value))

/** A result's dollars and models, each field decoded on its own. */
const reportOf = (fields: Fields): ClaudeResultReport => ({
  dollars: field(fields, ClaudeCostFields.TotalCost, decodeDollars),
  byModel: modelsOf(fields),
})

/**
 * One field of `fields`, decoded with `decode`; none when missing or invalid.
 */
const field = <A>(
  fields: Fields,
  name: string,
  decode: (value: unknown) => Option.Option<A>,
): Option.Option<A> => Option.flatMap(Record.get(fields, name), decode)

/**
 * One entry per key of a result's `modelUsage`, sorted by model name in
 * code-unit order; empty when it is missing or not an object. The JSON's own
 * order is not kept, since `JSON.parse` moves integer-like keys first (the
 * coordinator's ruling R2 on review finding F6).
 */
const modelsOf = (fields: Fields): ReadonlyArray<ClaudeModelUsage> =>
  Arr.map(
    Arr.sort(
      Option.match(field(fields, ClaudeCostFields.ModelUsage, decodeObject), {
        onNone: noEntries,
        onSome: Record.toEntries,
      }),
      byModelName,
    ),
    modelUsageOf,
  )

/** No `modelUsage` entries. */
const noEntries = (): ReadonlyArray<ModelEntry> => Arr.empty()

/** No fields: the usage of an entry that is not an object. */
const noFields = (): Fields => ({})

/**
 * One model's usage: each field decoded on its own, all absent when the
 * entry is not an object.
 */
const modelUsageOf = ([model, entry]: ModelEntry): ClaudeModelUsage => {
  const usage = Option.getOrElse(decodeObject(entry), noFields)
  const tokens = (name: string) => field(usage, name, decodeTokens)
  return {
    model,
    inputTokens: tokens(ClaudeCostFields.Input),
    cacheReadInputTokens: tokens(ClaudeCostFields.CacheRead),
    cacheCreationInputTokens: tokens(ClaudeCostFields.CacheCreation),
    outputTokens: tokens(ClaudeCostFields.Output),
    thinkingTokens: tokens(ClaudeCostFields.Thinking),
    costUSD: field(usage, ClaudeCostFields.Cost, decodeDollars),
  }
}
