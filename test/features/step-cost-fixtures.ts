// What the step-cost tests share (dogfood-20): the fixtures' bytes, the
// decoders run as Program runs them, and the expected per-model entries
// written out from the fixtures' last `modelUsage`.
import { Option } from "effect"
import { readFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import type { ClaudeModelUsage } from "../../src/domain/step-cost.ts"
import { claudeReported, codexReported } from "../../src/features/step-cost.ts"
import { claudeCostLines } from "../../src/format/claude-cost.ts"
import { codexCostTurns } from "../../src/format/codex-cost.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"

/** The bytes of `test/fixtures/cost/<name>`. */
export const costFixture = (name: string): Uint8Array =>
  readFileSync(`test/fixtures/cost/${name}`)

const encoder = new TextEncoder()

/** `text` as UTF-8 bytes. */
export const bytesOf = (text: string): Uint8Array => encoder.encode(text)

/** Joins byte strings. */
export const joined = (...parts: ReadonlyArray<Uint8Array>): Uint8Array =>
  new Uint8Array(parts.flatMap((part) => Array.from(part)))

/** Claude's reported cost for a raw file's bytes, as Program derives it. */
export const claudeCostOf = (bytes: Uint8Array) =>
  claudeReported(claudeCostLines(strictUtf8)(bytes))

/** The model a Codex review pins, as the tests spell it. */
export const reviewModel = "gpt-6.2-sol"

/** Codex's reported cost for a raw file's bytes, as Program derives it. */
export const codexCostOf = (bytes: Uint8Array) =>
  codexReported(reviewModel, codexCostTurns(strictUtf8)(bytes))

/** A model's usage with every field present. */
export const usage = (
  model: string,
  fields: {
    readonly input: number
    readonly cacheRead: number
    readonly cacheCreation: number
    readonly output: number
    readonly thinking: number
    readonly cost: number
  },
): ClaudeModelUsage => ({
  model,
  inputTokens: Option.some(fields.input),
  cacheReadInputTokens: Option.some(fields.cacheRead),
  cacheCreationInputTokens: Option.some(fields.cacheCreation),
  outputTokens: Option.some(fields.output),
  thinkingTokens: Option.some(fields.thinking),
  costUSD: Option.some(fields.cost),
})

/**
 * The two models of `claude-two-models.jsonl`'s result, sorted by name: the
 * file gives Opus first, and `byModel` is in code-unit order of the names
 * (the coordinator's ruling R2 on finding F6).
 */
export const twoModels = [
  usage("claude-haiku-5-5", {
    input: 12,
    cacheRead: 97095,
    cacheCreation: 24118,
    output: 9505,
    thinking: 3507,
    cost: 0.0087394,
  }),
  usage("claude-opus-5-5", {
    input: 88,
    cacheRead: 3777553,
    cacheCreation: 143122,
    output: 36029,
    thinking: 6078,
    cost: 2.6214185999999997,
  }),
]

/** The one model of `claude-seven-rising.jsonl`'s last result. */
export const risingModels = [
  usage("claude-opus-5-5", {
    input: 140,
    cacheRead: 6519715,
    cacheCreation: 132427,
    output: 50487,
    thinking: 20226,
    cost: 3.3736590000000004,
  }),
]

/** The one model of `claude-seven-rising.jsonl`'s sixth result. */
export const sixthModels = [
  usage("claude-opus-5-5", {
    input: 134,
    cacheRead: 6229312,
    cacheCreation: 131773,
    output: 49918,
    thinking: 20226,
    cost: 3.2989424000000005,
  }),
]

/** The two models of `claude-seven-repeated.jsonl`'s last result. */
export const repeatedModels = [
  usage("claude-opus-5-5", {
    input: 514,
    cacheRead: 101642704,
    cacheCreation: 610339,
    output: 266618,
    thinking: 87095,
    cost: 30.54566879999998,
  }),
  usage("claude-sonnet-5-5", {
    input: 24,
    cacheRead: 836444,
    cacheCreation: 179261,
    output: 81089,
    thinking: 190,
    cost: 1.3427349,
  }),
]

/** The one model of `claude-flushed.jsonl`'s last result. */
export const flushedModels = [
  usage("claude-opus-5-5", {
    input: 704,
    cacheRead: 32903495,
    cacheCreation: 991903,
    output: 345056,
    thinking: 140573,
    cost: 18.996318,
  }),
]
