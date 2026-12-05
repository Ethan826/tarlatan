// Synthetic streams for the cases the real fixtures do not hold
// (dogfood-20 owner rulings 2 and 3): a missing or invalid cost field is
// absent, never 0, and never drops its result or model; an invalid last
// total never falls back to an earlier one; `byModel` is sorted by name; a
// line is decoded on its own as strict UTF-8. The invalid-field streams are
// files in test/fixtures/cost/ beside the real ones (the coordinator's
// ruling R2 on finding F11); the cases built from bytes that are not UTF-8,
// or from where a line ends, stay inline.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  ClaudeCost,
  type ClaudeModelUsage,
  NoCostReported,
} from "../../src/domain/step-cost.ts"
import {
  bytesOf,
  claudeCostOf,
  costFixture,
  joined,
  usage,
} from "./step-cost-fixtures.ts"

/** The model every synthetic result names. */
const opusName = "claude-opus-5-5"

/** A model's fields as Claude writes them, without `outputTokens`. */
const opusWithoutOutput = {
  inputTokens: 3,
  cacheReadInputTokens: 40,
  cacheCreationInputTokens: 50,
  thinkingTokens: 2,
  costUSD: 0.5,
}

/** A model's fields as Claude writes them. */
const opusFields = { ...opusWithoutOutput, outputTokens: 7 }

/** The entry {@link opusFields} decodes to. */
const opus = usage(opusName, {
  input: 3,
  cacheRead: 40,
  cacheCreation: 50,
  output: 7,
  thinking: 2,
  cost: 0.5,
})

/** A result without `total_cost_usd`, with {@link opusFields}. */
const resultWithoutTotal = {
  type: "result",
  subtype: "success",
  modelUsage: { [opusName]: opusFields },
}

/** One result line: {@link resultWithoutTotal}, a total, then `fields`. */
const resultLine = (fields: Record<string, unknown> = {}) =>
  JSON.stringify({ ...resultWithoutTotal, total_cost_usd: 0.5, ...fields })

/** A stream of `lines`, each ended with a newline. */
const stream = (...lines: ReadonlyArray<string>) =>
  bytesOf(lines.map((line) => `${line}\n`).join(""))

/** A one-result cost, ended on it, with `dollars` and `byModel`. */
const oneResult = (
  dollars: Option.Option<number>,
  byModel: ReadonlyArray<ClaudeModelUsage> = [opus],
) => new ClaudeCost({ results: 1, endedOnResult: true, dollars, byModel })

/** Two bytes that are not UTF-8. */
const notUtf8 = new Uint8Array([0xff, 0xfe])

describe("an invalid or missing total", () => {
  it.each([
    "claude-invalid-total-null.jsonl",
    "claude-invalid-total-negative.jsonl",
    "claude-invalid-total-string.jsonl",
    "claude-invalid-total-missing.jsonl",
  ])("%s", (name) => {
    expect(claudeCostOf(costFixture(name))).toEqual(oneResult(Option.none()))
  })

  it("an earlier result's valid total is never taken", () => {
    const bytes = costFixture("claude-invalid-total-after-valid.jsonl")
    expect(claudeCostOf(bytes)).toEqual(
      new ClaudeCost({
        results: 2,
        endedOnResult: true,
        dollars: Option.none(),
        byModel: [opus],
      }),
    )
  })
})

describe("an invalid or missing model field", () => {
  const withoutOutput = { ...opus, outputTokens: Option.none() }

  it.each([
    "claude-invalid-output-fractional.jsonl",
    "claude-invalid-output-negative.jsonl",
    "claude-invalid-output-unsafe.jsonl",
    "claude-invalid-output-string.jsonl",
    "claude-invalid-output-null.jsonl",
    "claude-invalid-output-missing.jsonl",
  ])("%s", (name) => {
    expect(claudeCostOf(costFixture(name))).toEqual(
      oneResult(Option.some(0.5), [withoutOutput]),
    )
  })

  it("an empty modelUsage, or none, gives no models", () => {
    const empty = costFixture("claude-model-usage-empty.jsonl")
    const none = costFixture("claude-model-usage-none.jsonl")
    expect(claudeCostOf(empty)).toEqual(oneResult(Option.some(0.5), []))
    expect(claudeCostOf(none)).toEqual(oneResult(Option.some(0.5), []))
  })
})

describe("the order of byModel", () => {
  /** A model with `outputTokens` alone. */
  const outputOnly = (model: string, output: number): ClaudeModelUsage => ({
    model,
    inputTokens: Option.none(),
    cacheReadInputTokens: Option.none(),
    cacheCreationInputTokens: Option.none(),
    outputTokens: Option.some(output),
    thinkingTokens: Option.none(),
    costUSD: Option.none(),
  })

  // `JSON.parse` moves the keys `2` and `1` before `Opus`, so the JSON's own
  // order cannot be kept (finding F6). A decoder that kept the parsed order
  // passes this case and fails the two-models fixture, whose file gives Opus
  // before Haiku (step-cost-fixtures.test.ts).
  it("is code-unit order of the names, whatever JSON.parse gives", () => {
    const bytes = costFixture("claude-model-order.jsonl")
    expect(claudeCostOf(bytes)).toEqual(
      oneResult(Option.some(0.5), [
        outputOnly("1", 30),
        outputOnly("2", 20),
        outputOnly("Opus", 10),
      ]),
    )
  })
})

describe("lines decoded one at a time", () => {
  it("a line that is not UTF-8 before the result", () => {
    const bytes = joined(notUtf8, bytesOf(`\n${resultLine()}\n`))
    expect(claudeCostOf(bytes)).toEqual(oneResult(Option.some(0.5)))
  })

  it("one bad byte inside the last result skips it, not the stream", () => {
    const earlier = resultLine({ total_cost_usd: 0.25 })
    const [head, tail] = resultLine({ total_cost_usd: 0.75 }).split("success")
    const bytes = joined(
      bytesOf(`${earlier}\n${String(head)}succ`),
      new Uint8Array([0xff]),
      bytesOf(`ess${String(tail)}\n`),
    )
    expect(claudeCostOf(bytes)).toEqual(
      new ClaudeCost({
        results: 1,
        endedOnResult: false,
        dollars: Option.some(0.25),
        byModel: [opus],
      }),
    )
  })

  it("a complete last result with no final newline counts", () => {
    expect(claudeCostOf(bytesOf(resultLine()))).toEqual(
      oneResult(Option.some(0.5)),
    )
  })

  it("a malformed last line after the result: not ended on it", () => {
    const bytes = bytesOf(`${resultLine()}\n{"type":"res`)
    expect(claudeCostOf(bytes)).toEqual(
      new ClaudeCost({
        results: 1,
        endedOnResult: false,
        dollars: Option.some(0.5),
        byModel: [opus],
      }),
    )
  })

  it("empty lines after the result do not end it", () => {
    expect(claudeCostOf(bytesOf(`${resultLine()}\n\n\n`))).toEqual(
      oneResult(Option.some(0.5)),
    )
  })

  it("a stream with no result reports no cost", () => {
    expect(claudeCostOf(stream('{"type":"system"}', "not json"))).toEqual(
      new NoCostReported(),
    )
  })
})
