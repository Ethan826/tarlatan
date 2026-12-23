// A recorded cost in words, for `task status`'s text (dogfood-20 owner
// ruling 7; review finding F1 of mxapq7tl-1e2s79): the text output shows each
// review's cost as `--json` does, one line per review. Each client keeps its
// own field names, as the record does; a field the record does not hold is
// left out of the line, never shown as 0.
import { Array as Arr, Match, Option, String as Str } from "effect"
import type {
  ClaudeCost,
  ClaudeModelUsage,
  CodexCost,
  CostRawUnreadable,
} from "../domain/step-cost.ts"
import type { ShownCost } from "../domain/step-cost-totals.ts"

/** A field's name and its value, which may be absent. */
type NamedValue = readonly [string, Option.Option<number>]

/**
 * `cost` in words: `unrecorded`, `none reported`, `raw file unreadable:
 * <reason>`, `claude results <n> ended on result|not ended on result dollars
 * <amount>|unknown models <model> <field> <value>, ...; ...|none`, or `codex
 * model <model> turns <n> tokens <field> <value>, ...|none`.
 */
export const costText = (cost: ShownCost): string =>
  Match.valueTags(cost, {
    ClaudeCost: claudeText,
    CodexCost: codexText,
    NoCostReported: () => "none reported",
    CostRawUnreadable: unreadableText,
    CostUnrecorded: () => "unrecorded",
  })

/** A Claude cost: results, whether it ended on one, dollars and models. */
const claudeText = (cost: ClaudeCost): string =>
  Str.ReducerConcat.combineAll([
    `claude results ${String(cost.results)} `,
    `${cost.endedOnResult ? "ended on result" : "not ended on result"} `,
    `dollars ${dollarsText(cost.dollars)} models ${modelsText(cost.byModel)}`,
  ])

/** A Codex cost: the pinned model, its turns and its token sums. */
const codexText = (cost: CodexCost): string =>
  Str.ReducerConcat.combineAll([
    `codex model ${cost.model} turns ${String(cost.turns)} tokens `,
    valuesText([
      ["input_tokens", cost.tokens.input_tokens],
      ["cached_input_tokens", cost.tokens.cached_input_tokens],
      ["cache_write_input_tokens", cost.tokens.cache_write_input_tokens],
      ["output_tokens", cost.tokens.output_tokens],
      ["reasoning_output_tokens", cost.tokens.reasoning_output_tokens],
    ]),
  ])

/** A raw file that could not be read, with the read's reason. */
const unreadableText = (unreadable: CostRawUnreadable): string =>
  `raw file unreadable: ${unreadable.reason}`

/** A dollar amount, or `unknown`. */
const dollarsText = (dollars: Option.Option<number>): string =>
  Option.getOrElse(Option.map(dollars, String), () => "unknown")

/** Each model's usage, joined by `; `, or `none`. */
const modelsText = (models: ReadonlyArray<ClaudeModelUsage>): string =>
  Arr.match(models, {
    onEmpty: () => "none",
    onNonEmpty: (entries) => Arr.join(Arr.map(entries, modelText), "; "),
  })

/** One model's name and the fields its entry holds. */
const modelText = (usage: ClaudeModelUsage): string =>
  Str.ReducerConcat.combineAll([
    `${usage.model} `,
    valuesText([
      ["inputTokens", usage.inputTokens],
      ["cacheReadInputTokens", usage.cacheReadInputTokens],
      ["cacheCreationInputTokens", usage.cacheCreationInputTokens],
      ["outputTokens", usage.outputTokens],
      ["thinkingTokens", usage.thinkingTokens],
      ["costUSD", usage.costUSD],
    ]),
  ])

/** The present values as `<name> <value>`, joined by `, `, or `none`. */
const valuesText = (values: ReadonlyArray<NamedValue>): string =>
  Arr.match(Arr.getSomes(Arr.map(values, presentValue)), {
    onEmpty: () => "none",
    onNonEmpty: (present) => Arr.join(present, ", "),
  })

/** One value as `<name> <value>`, none when it is absent. */
const presentValue = ([name, value]: NamedValue): Option.Option<string> =>
  Option.map(value, (number) => `${name} ${String(number)}`)
