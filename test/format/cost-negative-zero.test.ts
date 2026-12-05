// Negative zero in a cost field is recorded as 0 (the coordinator's ruling
// R4 on review finding F2 of mxaqjb88-1zh5br). Cost fields are judged as
// `JSON.parse` reads them, so `-0`, `-0.0` and `-1e-400` all arrive as
// negative zero and pass the at-least-0 checks; the decoders record each as
// 0. Every number here is checked with `toBe`, which compares with
// `Object.is`, so a decoder that kept negative zero fails it.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import type {
  ClaudeModelUsage,
  ClaudeResultReport,
  CodexTokens,
} from "../../src/domain/step-cost.ts"
import { claudeCostLines } from "../../src/format/claude-cost.ts"
import { codexCostTurns } from "../../src/format/codex-cost.ts"
import { positiveZero } from "../../src/format/cost-lines.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { costFixture } from "../features/step-cost-fixtures.ts"

/** A field's value, or a marker that cannot be 0 when it is absent. */
const valueOf = (field: Option.Option<number>): number | string =>
  Option.getOrElse(field, () => "absent")

/** A report with no dollars and no models, for a missing last result. */
const noReport: ClaudeResultReport = { dollars: Option.none(), byModel: [] }

/** The last line's result report of `claude-negative-zero.jsonl`. */
const claudeReport = (): ClaudeResultReport =>
  Option.getOrElse(
    Option.flatten(
      Arr.last(
        claudeCostLines(strictUtf8)(costFixture("claude-negative-zero.jsonl")),
      ),
    ),
    () => noReport,
  )

describe("negative zero in a cost field", () => {
  it("is 0 in Claude's total and model fields", () => {
    const report = claudeReport()
    expect(valueOf(report.dollars)).toBe(0)
    expect(report.byModel).toHaveLength(1)
    const opus = Arr.head(report.byModel)
    const fieldOf = (
      pick: (usage: ClaudeModelUsage) => Option.Option<number>,
    ) => valueOf(Option.flatMap(opus, pick))
    expect(fieldOf((usage) => usage.inputTokens)).toBe(0)
    expect(fieldOf((usage) => usage.outputTokens)).toBe(0)
    expect(fieldOf((usage) => usage.costUSD)).toBe(0)
    expect(fieldOf((usage) => usage.cacheReadInputTokens)).toBe("absent")
  })

  it("is 0 in Codex's token fields", () => {
    const turns = codexCostTurns(strictUtf8)(
      costFixture("codex-negative-zero.jsonl"),
    )
    expect(turns).toHaveLength(1)
    const turn = Arr.head(turns)
    const fieldOf = (pick: (tokens: CodexTokens) => Option.Option<number>) =>
      valueOf(Option.flatMap(turn, pick))
    expect(fieldOf((tokens) => tokens.input_tokens)).toBe(0)
    expect(fieldOf((tokens) => tokens.output_tokens)).toBe(0)
    expect(fieldOf((tokens) => tokens.cached_input_tokens)).toBe(0)
    expect(fieldOf((tokens) => tokens.reasoning_output_tokens)).toBe("absent")
  })

  it("leaves every other value unchanged", () => {
    expect(positiveZero(-0)).toBe(0)
    expect(positiveZero(0)).toBe(0)
    expect(positiveZero(2.5)).toBe(2.5)
    expect(positiveZero(-1)).toBe(-1)
  })
})
