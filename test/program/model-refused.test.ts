// Dogfood-31 ruling 6: classification recognizes a model Codex refuses,
// from the failure message's words ("model is not supported when using
// Codex with"), in an `error` event's `message` or a `turn.failed`'s
// `error.message`, as it recognizes a usage limit, while the outcome stays
// what it is today (`Unclassified`). Each captured stream (Codex 0.170.0
// and 0.174.0, research/live/model-refused-2026-12-09/) is recognized, and
// so is each envelope alone. A matching `error` followed by an unrelated
// `turn.failed` is not: the refusal must be the failure that ended the run
// (task finding F1); a `turn.failed` with no message names no cause, so
// the `error` before it decides (review mxfj0i23 F1). The phrase in an
// ignored item (an `agent_message`, or the "Model metadata ... not found"
// `error` item) is not; nor is a matching `error` followed by a completed
// turn and exit 0; a stream with both the refusal and a usage limit stays
// `RateLimited` and is not reported as a refused model. Counterexamples:
// detection from prose, an item or a recovered error; a usage limit taken
// for a refused model.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, String as Str } from "effect"
import type { StdoutLine } from "../../src/domain/process.ts"
import {
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { modelRefused } from "../../src/features/model-refused.ts"
import { classifyAttempt } from "../../src/features/step-outcome.ts"
import { codexDecoded } from "../../src/program/client-output.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { exitedWith, killedBy } from "../fixtures/clients/fake-client.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"

/** The captured streams, by file name. */
const captured = rawTexts(
  import.meta.glob<RawModule>("../fixtures/clients/codex-model-refused*", {
    query: "?raw",
    eager: true,
  }),
)

/** A text's non-empty lines. */
const linesOf = (text: string) =>
  Arr.filter(Str.split(text, "\n"), Str.isNonEmpty)

/** Text lines as the starter streams them. */
const asLines = (lines: ReadonlyArray<string>): ReadonlyArray<StdoutLine> =>
  lines.map((line) => Result.succeed(line))

/** The outcome and the refusal judgment of a reviewer's `lines`. */
const judged = (lines: ReadonlyArray<string>, exit = exitedWith(1)) => {
  const client = codexDecoded(asLines(lines))
  return {
    outcome: classifyAttempt(Roles.Reviewer, exit, {
      client,
      findings: Option.some(Result.succeed([])),
    }),
    refused: modelRefused(client, exit),
  }
}

const phrase =
  "The 'gpt-not-offered-probe' model is not supported when using Codex " +
  "with a ChatGPT account."
const started = [
  '{"type":"thread.started","thread_id":' +
    '"01a2584c-d835-7592-b67f-cc2fb62d139c"}',
  '{"type":"turn.started"}',
]
const refusedError = JSON.stringify({ type: "error", message: phrase })
const refusedFailed = JSON.stringify({
  type: "turn.failed",
  error: { message: phrase },
})
const otherFailed =
  '{"type":"turn.failed","error":{"message":"stream disconnected"}}'
const otherError = '{"type":"error","message":"Reconnecting... 1/5"}'
const metadataItem = JSON.stringify({
  type: "item.completed",
  item: {
    id: "item_0",
    type: "error",
    message:
      "Model metadata for `gpt-not-offered-probe` not found. Defaulting " +
      "to fallback metadata; this can degrade performance and cause issues.",
  },
})
const proseItem = JSON.stringify({
  type: "item.completed",
  item: { id: "item_1", type: "agent_message", text: phrase },
})
const metadataPhraseItem = JSON.stringify({
  type: "item.completed",
  item: { id: "item_2", type: "error", message: phrase },
})
const limitError =
  '{"type":"error","message":"You’ve hit your usage limit. Try again."}'

describe("a refused model (ruling 6)", () => {
  it("is recognized in each captured stream, outcome Unclassified", () => {
    const names = Object.keys(captured).sort()
    expect(names).toHaveLength(2)
    for (const name of names) {
      const lines = linesOf(captured[name] ?? "")
      expect(lines).toHaveLength(5)
      expect(judged(lines)).toEqual({
        outcome: new Unclassified(),
        refused: true,
      })
    }
  })
  it("is recognized from the error alone and the turn.failed alone", () => {
    for (const lines of [
      [...started, refusedError],
      [...started, refusedFailed],
      [...started, otherError, refusedFailed],
    ]) {
      expect(judged(lines)).toEqual({
        outcome: new Unclassified(),
        refused: true,
      })
    }
  })
  it("is not recognized when an unrelated turn.failed ends the run", () => {
    expect(judged([...started, refusedError, otherFailed])).toEqual({
      outcome: new Unclassified(),
      refused: false,
    })
  })
  it("is recognized when a bare turn.failed follows it", () => {
    // Review mxfj0i23 F1: a `turn.failed` with no message names no cause,
    // so the refusal in the `error` before it is why the run ended.
    // Review mxfjxt04 F1: an empty or blank message names none either.
    for (const bare of [
      '{"type":"turn.failed"}',
      '{"type":"turn.failed","error":{"code":"x"}}',
      '{"type":"turn.failed","error":{"message":""}}',
      '{"type":"turn.failed","error":{"message":"  "}}',
    ]) {
      expect(judged([...started, refusedError, bare])).toEqual({
        outcome: new Unclassified(),
        refused: true,
      })
    }
  })
  it("is recognized when a lifecycle event precedes a bare turn.failed", () => {
    // Review mxfjma5g F1: a `thread.started` or `turn.started` between the
    // refusing `error` and a bare `turn.failed` is not a failure, so it
    // cannot stand in for the last `error`.
    for (const lifecycle of started) {
      expect(
        judged([...started, refusedError, lifecycle, '{"type":"turn.failed"}']),
      ).toEqual({ outcome: new Unclassified(), refused: true })
    }
  })
  it("is not recognized from a bare turn.failed after another error", () => {
    const bare = '{"type":"turn.failed"}'
    for (const lines of [
      [...started, refusedError, otherError, bare],
      [...started, bare],
    ]) {
      expect(judged(lines)).toEqual({
        outcome: new Unclassified(),
        refused: false,
      })
    }
  })
  it("is not recognized from an item, the model's prose included", () => {
    for (const item of [metadataItem, proseItem, metadataPhraseItem]) {
      expect(judged([...started, item, otherFailed])).toEqual({
        outcome: new Unclassified(),
        refused: false,
      })
    }
  })
  it("is not recognized from an item that is the stream's only failure", () => {
    // No later `turn.failed` or `error` to take precedence (review F1): a
    // decoder that promoted the item's text to a failure would report it.
    for (const item of [proseItem, metadataPhraseItem]) {
      expect(judged([...started, item])).toEqual({
        outcome: new Unclassified(),
        refused: false,
      })
    }
  })
  it("is not recognized when the turn completed and Codex exited 0", () => {
    const recovered = [refusedError, ...codexCompletedLines]
    expect(judged(recovered, exitedWith(0))).toEqual({
      outcome: new Success(),
      refused: false,
    })
  })
  it("yields to a usage limit, which stays RateLimited", () => {
    for (const lines of [
      [...started, refusedError, limitError],
      [...started, limitError, refusedFailed],
    ]) {
      expect(judged(lines)).toEqual({
        outcome: new RateLimited({ windows: [] }),
        refused: false,
      })
    }
  })
  it("is not recognized in a clean run or a run ended by a signal", () => {
    expect(judged(codexCompletedLines, exitedWith(0)).refused).toBe(false)
    const lines = linesOf(Object.values(captured)[0] ?? "")
    expect(judged(lines, killedBy("SIGTERM")).refused).toBe(false)
  })
})
