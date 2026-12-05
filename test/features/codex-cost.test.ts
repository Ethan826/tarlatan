// Codex's cost over several turns (dogfood-20 owner ruling 2): each token
// field summed over the turns that carried it validly, absent when none did
// or when the sum would pass `Number.MAX_SAFE_INTEGER`; an invalid field
// never drops its turn's other fields.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  CodexCost,
  type CodexTokens,
  NoCostReported,
} from "../../src/domain/step-cost.ts"
import { safeTokenSum } from "../../src/features/step-cost.ts"
import {
  bytesOf,
  codexCostOf,
  costFixture,
  reviewModel,
} from "./step-cost-fixtures.ts"

/** A `turn.completed` line with `usage`. */
const turn = (usage: unknown) =>
  JSON.stringify({ type: "turn.completed", usage })

/** A Codex stream of `lines` around a thread start. */
const stream = (...lines: ReadonlyArray<string>) =>
  bytesOf(
    [
      '{"type":"thread.started","thread_id":"t"}',
      '{"type":"turn.started"}',
      ...lines,
    ]
      .map((line) => `${line}\n`)
      .join(""),
  )

/** Every token field absent. */
const noTokens: CodexTokens = {
  input_tokens: Option.none(),
  cached_input_tokens: Option.none(),
  cache_write_input_tokens: Option.none(),
  output_tokens: Option.none(),
  reasoning_output_tokens: Option.none(),
}

/** A Codex cost over `turns` turns with `tokens` over {@link noTokens}. */
const codexCost = (turns: number, tokens: Partial<CodexTokens>) =>
  new CodexCost({
    turns,
    model: reviewModel,
    tokens: { ...noTokens, ...tokens },
  })

describe("Codex's turns summed", () => {
  it("two turns sum each field", () => {
    const bytes = stream(
      turn({
        input_tokens: 100,
        cached_input_tokens: 60,
        cache_write_input_tokens: 11,
        output_tokens: 7,
        reasoning_output_tokens: 5,
      }),
      turn({
        input_tokens: 50,
        cached_input_tokens: 40,
        cache_write_input_tokens: 23,
        output_tokens: 3,
        reasoning_output_tokens: 19,
      }),
    )
    expect(codexCostOf(bytes)).toEqual(
      codexCost(2, {
        input_tokens: Option.some(150),
        cached_input_tokens: Option.some(100),
        cache_write_input_tokens: Option.some(34),
        output_tokens: Option.some(10),
        reasoning_output_tokens: Option.some(24),
      }),
    )
  })

  it("a field in only one turn is that turn's value", () => {
    const bytes = stream(
      turn({ input_tokens: 100, reasoning_output_tokens: 9 }),
      turn({ input_tokens: 50 }),
    )
    expect(codexCostOf(bytes)).toEqual(
      codexCost(2, {
        input_tokens: Option.some(150),
        reasoning_output_tokens: Option.some(9),
      }),
    )
  })

  it("a sum above Number.MAX_SAFE_INTEGER is left out", () => {
    const bytes = stream(
      turn({ input_tokens: Number.MAX_SAFE_INTEGER, output_tokens: 1 }),
      turn({ input_tokens: 1, output_tokens: 2 }),
      turn({ input_tokens: 0 }),
    )
    expect(codexCostOf(bytes)).toEqual(
      codexCost(3, { output_tokens: Option.some(3) }),
    )
  })

  it("one invalid field beside valid ones keeps the valid ones", () => {
    const bytes = costFixture("codex-invalid-field.jsonl")
    expect(codexCostOf(bytes)).toEqual(
      codexCost(1, { output_tokens: Option.some(8) }),
    )
  })

  it("a turn with no usage counts, with no fields", () => {
    expect(codexCostOf(stream('{"type":"turn.completed"}'))).toEqual(
      codexCost(1, {}),
    )
  })

  it("no completed turn reports no cost", () => {
    expect(codexCostOf(stream('{"type":"turn.failed"}'))).toEqual(
      new NoCostReported(),
    )
  })
})

describe("safeTokenSum", () => {
  it("never wraps or rounds past the bound", () => {
    expect(safeTokenSum([Number.MAX_SAFE_INTEGER, 1])).toEqual(Option.none())
    expect(safeTokenSum([Number.MAX_SAFE_INTEGER, 1, -1])).toEqual(
      Option.none(),
    )
    expect(safeTokenSum([Number.MAX_SAFE_INTEGER - 1, 1])).toEqual(
      Option.some(Number.MAX_SAFE_INTEGER),
    )
    expect(safeTokenSum([])).toEqual(Option.some(0))
  })
})
