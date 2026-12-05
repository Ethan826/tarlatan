// A step's reported cost from its decoded cost lines (dogfood-20 owner
// rulings 2 and 3; coordinator plumbing design, section 3). Claude's
// `total_cost_usd` is a running total, so the cost is the last result's
// alone: summing the results would count the same dollars up to seven times
// (design, oracle 1). Codex reports one `turn.completed` per turn, so its
// tokens are summed over the turns. A sum of token counts that would pass
// `Number.MAX_SAFE_INTEGER` is left out, as an invalid field is.
import { Array as Arr, Option, Schema } from "effect"
import {
  ClaudeCost,
  type ClaudeCostLine,
  CodexCost,
  type CodexTokens,
  NoCostReported,
  TokenCount,
} from "../domain/step-cost.ts"

/** A token field of {@link domain/step-cost!CodexTokens}. */
type CodexTokenField = keyof CodexTokens

/**
 * Claude's cost from the non-empty lines of its raw file: `results` counts
 * the result lines that decoded; `dollars` and `byModel` are the last
 * result's, never an earlier one's; `endedOnResult` is true when the last
 * line is that result. No result gives {@link domain/step-cost!NoCostReported}.
 */
export const claudeReported = (
  lines: ReadonlyArray<ClaudeCostLine>,
): ClaudeCost | NoCostReported => {
  const reports = Arr.getSomes(lines)
  return Option.match(Arr.last(reports), {
    onNone: () => new NoCostReported(),
    onSome: (last) =>
      new ClaudeCost({
        results: Arr.length(reports),
        endedOnResult: Option.isSome(Option.flatten(Arr.last(lines))),
        dollars: last.dollars,
        byModel: last.byModel,
      }),
  })
}

/**
 * Codex's cost from the token counts of its completed turns: `turns` counts
 * them, `model` is the model the review profile pins, and each token field is
 * the sum over the turns that carried it, absent when none did or when the
 * sum would pass `Number.MAX_SAFE_INTEGER`. No turn gives
 * {@link domain/step-cost!NoCostReported}.
 */
export const codexReported = (
  model: string,
  turns: ReadonlyArray<CodexTokens>,
): CodexCost | NoCostReported =>
  Arr.isReadonlyArrayNonEmpty(turns)
    ? new CodexCost({
        turns: Arr.length(turns),
        model,
        tokens: summedTokens(turns),
      })
    : new NoCostReported()

/**
 * The sum of token counts `values`, none when it would pass
 * `Number.MAX_SAFE_INTEGER`; 0 for no values. Once a partial sum passes the
 * bound, the sum stays none.
 */
export const safeTokenSum = (
  values: ReadonlyArray<number>,
): Option.Option<number> => Arr.reduce(values, Option.some(0), addedSafely)

const isTokenCount = Schema.is(TokenCount)

/** A partial sum with one more count, none once it passes the bound. */
const addedSafely = (sum: Option.Option<number>, value: number) =>
  Option.filter(Option.map(sum, plus(value)), isTokenCount)

/** Adds `value`. */
const plus =
  (value: number) =>
  (sum: number): number =>
    sum + value

/** Each Codex token field summed over the turns that carried it. */
const summedTokens = (turns: ReadonlyArray<CodexTokens>): CodexTokens => {
  const sum = fieldSum(turns)
  return {
    input_tokens: sum("input_tokens"),
    cached_input_tokens: sum("cached_input_tokens"),
    cache_write_input_tokens: sum("cache_write_input_tokens"),
    output_tokens: sum("output_tokens"),
    reasoning_output_tokens: sum("reasoning_output_tokens"),
  }
}

/**
 * One token field summed over the turns that carried it: none when no turn
 * did, or when the sum would pass the bound.
 */
const fieldSum =
  (turns: ReadonlyArray<CodexTokens>) =>
  (name: CodexTokenField): Option.Option<number> => {
    const values = Arr.getSomes(Arr.map(turns, fieldOf(name)))
    return Arr.isReadonlyArrayNonEmpty(values)
      ? safeTokenSum(values)
      : Option.none()
  }

/** One turn's value of a token field. */
const fieldOf =
  (name: CodexTokenField) =>
  (turn: CodexTokens): Option.Option<number> =>
    turn[name]
