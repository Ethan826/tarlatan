// Each committed cost fixture (test/fixtures/cost/, trimmed copies of real
// streams) gives the value the dogfood-20 task's table expects, `byModel`
// compared whole: dollars from the last result, never their sum or the
// first; tokens from `modelUsage`, never from `usage`.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { verifiedReviewProfile } from "../../src/domain/profiles.ts"
import {
  ClaudeCost,
  CodexCost,
  NoCostReported,
} from "../../src/domain/step-cost.ts"
import {
  claudeCostOf,
  codexCostOf,
  costFixture,
  flushedModels,
  repeatedModels,
  reviewModel,
  risingModels,
  sixthModels,
  twoModels,
} from "./step-cost-fixtures.ts"

/** A Claude cost with dollars present. */
const claudeCost = (
  results: number,
  endedOnResult: boolean,
  dollars: number,
  byModel: ClaudeCost["byModel"],
) =>
  new ClaudeCost({
    results,
    endedOnResult,
    dollars: Option.some(dollars),
    byModel,
  })

describe("Claude's cost from the fixtures", () => {
  it("two models in one result", () => {
    expect(claudeCostOf(costFixture("claude-two-models.jsonl"))).toEqual(
      claudeCost(1, true, 2.6301579999999993, twoModels),
    )
  })

  it("seven rising totals: the last, not the sum or the first", () => {
    expect(claudeCostOf(costFixture("claude-seven-rising.jsonl"))).toEqual(
      claudeCost(7, true, 3.3736590000000004, risingModels),
    )
  })

  it("a total repeated seven times: counted once", () => {
    expect(claudeCostOf(costFixture("claude-seven-repeated.jsonl"))).toEqual(
      claudeCost(8, true, 31.888403699999984, repeatedModels),
    )
  })

  it("five results flushed together with empty since-last costs", () => {
    expect(claudeCostOf(costFixture("claude-flushed.jsonl"))).toEqual(
      claudeCost(7, true, 18.996318, flushedModels),
    )
  })

  it("an assistant line after the result: not ended on it", () => {
    expect(
      claudeCostOf(costFixture("claude-trailing-assistant.jsonl")),
    ).toEqual(claudeCost(1, false, 2.6301579999999993, twoModels))
  })

  it("a last line cut in half: the sixth result, not ended on it", () => {
    expect(claudeCostOf(costFixture("claude-cut-last-line.jsonl"))).toEqual(
      claudeCost(6, false, 3.2989424000000005, sixthModels),
    )
  })
})

describe("Codex's cost from the fixtures", () => {
  it("one turn", () => {
    expect(codexCostOf(costFixture("codex-one-turn.jsonl"))).toEqual(
      new CodexCost({
        turns: 1,
        model: reviewModel,
        tokens: {
          input_tokens: Option.some(1114690),
          cached_input_tokens: Option.some(1020160),
          cache_write_input_tokens: Option.some(0),
          output_tokens: Option.some(8084),
          reasoning_output_tokens: Option.some(720),
        },
      }),
    )
  })

  it("a run cut off by its usage limit reports no cost", () => {
    expect(codexCostOf(costFixture("codex-usage-limit.jsonl"))).toEqual(
      new NoCostReported(),
    )
  })

  it("the pinned model is the review profile's", () => {
    expect(verifiedReviewProfile.model).toBe(reviewModel)
  })
})
