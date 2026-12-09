// What a step or a task review cost, as its client reported it (dogfood-20
// owner rulings 1 and 2; coordinator plumbing design, section 3): Claude's
// last `result` with its dollars and per-model usage, Codex's
// `turn.completed` usage summed over its turns, no cost event at all, or a
// published raw file that could not be read. Each client keeps its own
// field names, Claude's camelCase and Codex's snake_case, because the two
// count tokens differently (design, adversarial review finding 6). A field
// the client left out or gave an invalid value is absent, never 0.
// `StepCostRecorded` needs log format 4. Re-exported by events.ts.
import { Schema } from "effect"
import type { Option } from "effect"
import { Client } from "./clients.ts"
import { OpId } from "./ids.ts"

/**
 * A token count as recorded: an integer from 0 to
 * `Number.MAX_SAFE_INTEGER` (`Schema.Int` holds only safe integers).
 */
export const TokenCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/** A dollar amount as recorded: a finite number at least 0. */
export const Dollars = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))

/** A token count that may be absent. */
const optionalTokens = Schema.OptionFromOptionalKey(TokenCount)

/**
 * One model's entry in the `modelUsage` of Claude's last result, under
 * Claude's own field names: `inputTokens` excludes cache reads. Every field
 * after `model` is absent when Claude left it out or gave an invalid value.
 */
export const ClaudeModelUsage = Schema.Struct({
  model: Schema.String,
  inputTokens: optionalTokens,
  cacheReadInputTokens: optionalTokens,
  cacheCreationInputTokens: optionalTokens,
  outputTokens: optionalTokens,
  thinkingTokens: optionalTokens,
  costUSD: Schema.OptionFromOptionalKey(Dollars),
})
/** One model's usage; see {@link ClaudeModelUsage}. */
export type ClaudeModelUsage = typeof ClaudeModelUsage.Type

/**
 * Codex's token counts under its own field names: `input_tokens` includes
 * cached input, and `reasoning_output_tokens` is part of the output. Each is
 * absent when no turn carried it validly, or when its sum would pass
 * `Number.MAX_SAFE_INTEGER`.
 */
export const CodexTokens = Schema.Struct({
  input_tokens: optionalTokens,
  cached_input_tokens: optionalTokens,
  cache_write_input_tokens: optionalTokens,
  output_tokens: optionalTokens,
  reasoning_output_tokens: optionalTokens,
})
/** Codex's token counts; see {@link CodexTokens}. */
export type CodexTokens = typeof CodexTokens.Type

/**
 * What one Claude `result` line reports, as Format decodes it: its
 * `total_cost_usd` and its `modelUsage` entries, each field validated on its
 * own.
 */
export interface ClaudeResultReport {
  readonly dollars: Option.Option<number>
  readonly byModel: ReadonlyArray<ClaudeModelUsage>
}

/**
 * One non-empty line of a Claude stream as Features reads it: the report of
 * a result line that decoded, or none for any other line.
 */
export type ClaudeCostLine = Option.Option<ClaudeResultReport>

/** A count of one or more events. */
const eventCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

const claudeCostClass = Schema.TaggedClass<ClaudeCost>()
/**
 * Claude's cost: `results` counts the result lines that decoded;
 * `endedOnResult` is true when the stream's last non-empty line is the last
 * of them, so a client that went on after a result, or a cut-off last line,
 * shows as a possible undercount; `dollars` is the last result's
 * `total_cost_usd`, a running total for the run, absent when that field is
 * missing or invalid and never taken from an earlier result; `byModel` has
 * one entry per key of the last result's `modelUsage`, sorted by model name in
 * code-unit order (`JSON.parse` reorders integer-like keys, so the JSON's own
 * order cannot be kept), empty when it has none. There is no total across
 * models.
 */
export class ClaudeCost extends claudeCostClass("ClaudeCost", {
  results: eventCount,
  endedOnResult: Schema.Boolean,
  dollars: Schema.OptionFromOptionalKey(Dollars),
  byModel: Schema.Array(ClaudeModelUsage),
}) {}

/**
 * Codex's cost: `turns` counts the `turn.completed` lines that decoded,
 * `model` is the model the launch passed to `-m`, the configured
 * `models.codex` (dogfood-31 ruling 7; before it, the review profile's
 * model, which every launch then ran), and `tokens` the sums over those
 * turns. Codex reports no dollars.
 */
export class CodexCost extends Schema.TaggedClass<CodexCost>()("CodexCost", {
  turns: eventCount,
  model: Schema.String,
  tokens: CodexTokens,
}) {}

/**
 * The published raw file held no cost event: a Claude stream with no result
 * that decoded, or a Codex stream with no `turn.completed` that decoded (a
 * crash, or a run cut off by its usage limit).
 */
export class NoCostReported extends Schema.TaggedClass<NoCostReported>()(
  "NoCostReported",
  {},
) {}

const costRawUnreadableClass = Schema.TaggedClass<CostRawUnreadable>()
/**
 * Reading the published raw file failed after it was published; `reason` is
 * the read's message. The step's outcome is not changed by it.
 */
export class CostRawUnreadable extends costRawUnreadableClass(
  "CostRawUnreadable",
  { reason: Schema.String },
) {}

/** A step's cost as recorded; see the members. */
export const ReportedCost = Schema.Union([
  ClaudeCost,
  CodexCost,
  NoCostReported,
  CostRawUnreadable,
])
/** A step's cost as recorded; see {@link ReportedCost}. */
export type ReportedCost = typeof ReportedCost.Type

const stepCostRecordedClass = Schema.TaggedClass<StepCostRecorded>()
/**
 * Step or task review `opId`, run by `client`, cost `reported`, read from
 * its published raw file. Appended in the batch that records its end: batch
 * F right after `ReportRecorded`, or right after `TaskReviewRecorded`.
 * Needs log format 4 (dogfood-20 owner ruling 1).
 */
export class StepCostRecorded extends stepCostRecordedClass(
  "StepCostRecorded",
  {
    opId: OpId,
    client: Client,
    reported: ReportedCost,
  },
) {}
