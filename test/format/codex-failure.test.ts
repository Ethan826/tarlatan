// Review mxfjma5g F1: Format reads a Codex failure only from a
// `turn.failed` or an `error` event. A lifecycle event (`thread.started`,
// `turn.started`) or a `turn.completed` is no failure; read as one, it
// would look like an `error` without a message, and Features' "last
// `error`" could pick it over a refusal. Counterexample: every event but
// `turn.completed` taken as a failure.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { decodeCodexEvent } from "../../src/format/codex.ts"
import { codexFailureOf } from "../../src/format/codex-failure.ts"

/**
 * The failure Format reads from a raw event; a raw event that does not
 * decode is reported as such, failing the comparison.
 */
const failureOf = (raw: unknown) =>
  Result.match(decodeCodexEvent(raw), {
    onSuccess: codexFailureOf,
    onFailure: () => "undecodable",
  })

const phrase =
  "The 'gpt-not-offered-probe' model is not supported when using Codex " +
  "with a ChatGPT account."

describe("codexFailureOf", () => {
  it("is none for a lifecycle event or a completed turn", () => {
    for (const raw of [
      {
        type: "thread.started",
        thread_id: "01a2584c-d835-7592-b67f-cc2fb62d139c",
      },
      { type: "turn.started" },
      { type: "turn.completed" },
    ]) {
      expect(failureOf(raw)).toEqual(Option.none())
    }
  })
  it("reads an error and a turn.failed, with or without a message", () => {
    expect(failureOf({ type: "error", message: phrase })).toEqual(
      Option.some({
        endsTurn: false,
        carriesMessage: true,
        modelRefused: true,
      }),
    )
    expect(failureOf({ type: "error" })).toEqual(
      Option.some({
        endsTurn: false,
        carriesMessage: false,
        modelRefused: false,
      }),
    )
    expect(
      failureOf({ type: "turn.failed", error: { message: phrase } }),
    ).toEqual(
      Option.some({ endsTurn: true, carriesMessage: true, modelRefused: true }),
    )
    expect(failureOf({ type: "turn.failed" })).toEqual(
      Option.some({
        endsTurn: true,
        carriesMessage: false,
        modelRefused: false,
      }),
    )
  })
  it("reads an empty or blank message as no message", () => {
    // Review mxfjxt04 F1: a blank message names no cause, as a missing one.
    for (const message of ["", "   ", "\n\t"]) {
      expect(failureOf({ type: "turn.failed", error: { message } })).toEqual(
        Option.some({
          endsTurn: true,
          carriesMessage: false,
          modelRefused: false,
        }),
      )
      expect(failureOf({ type: "error", message })).toEqual(
        Option.some({
          endsTurn: false,
          carriesMessage: false,
          modelRefused: false,
        }),
      )
    }
  })
})
