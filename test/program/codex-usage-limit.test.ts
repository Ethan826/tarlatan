// Codex's usage limit (dogfood-25 owner ruling 11): an `error` or a
// `turn.failed` whose message holds "hit your usage limit" classifies as
// `RateLimited` with no window, each envelope alone and both together as
// in the recorded stream (test/fixtures/clients/codex-usage-limit.jsonl,
// dogfood-23 review 6's, trimmed). An ordinary `error`, an ordinary
// `turn.failed` and a clean `turn.completed` keep their classes, and a
// malformed line and a signal keep their precedence. Matching any
// `turn.failed`, or only one envelope, fails here.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, String as Str } from "effect"
import {
  Crashed,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { StdoutLine } from "../../src/domain/process.ts"
import { Roles } from "../../src/domain/roles.ts"
import { classifyAttempt } from "../../src/features/step-outcome.ts"
import { codexDecoded } from "../../src/program/client-output.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { exitedWith, killedBy } from "../fixtures/clients/fake-client.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"

/** The recorded stream, the only file the pattern matches. */
const fixtureText =
  Object.values(
    rawTexts(
      import.meta.glob<RawModule>("../fixtures/clients/codex-usage*.jsonl", {
        query: "?raw",
        eager: true,
      }),
    ),
  )[0] ?? ""

/** The recorded stream's lines. */
const fixtureLines = Arr.filter(Str.split(fixtureText, "\n"), Str.isNonEmpty)

/** Text lines as the starter streams them. */
const asLines = (lines: ReadonlyArray<string>): ReadonlyArray<StdoutLine> =>
  lines.map((line) => Result.succeed(line))

/** A reviewer's outcome from Codex's lines, with an empty findings block. */
const outcome = (lines: ReadonlyArray<string>, exit = exitedWith(1)) =>
  classifyAttempt(Roles.Reviewer, exit, {
    client: codexDecoded(asLines(lines)),
    findings: Option.some(Result.succeed([])),
  })

const started = Arr.take(fixtureLines, 2)
const limitError =
  '{"type":"error","message":"You’ve hit your usage limit. Try again."}'
const limitFailed =
  '{"type":"turn.failed","error":{"message":"You’ve hit your usage ' +
  'limit. Try again."}}'
const otherError = '{"type":"error","message":"Reconnecting... 1/5"}'
const otherFailed =
  '{"type":"turn.failed","error":{"message":"stream disconnected"}}'
const cutOff = new RateLimited({ windows: [] })

describe("Codex's usage limit (dogfood-25 owner ruling 11)", () => {
  it("is RateLimited for the recorded stream", () => {
    expect(fixtureLines).toHaveLength(4)
    expect(outcome(fixtureLines)).toEqual(cutOff)
  })

  it("is RateLimited for the error alone and the turn.failed alone", () => {
    expect(outcome([...started, limitError])).toEqual(cutOff)
    expect(outcome([...started, limitFailed])).toEqual(cutOff)
  })

  it("keeps an ordinary error or turn.failed Unclassified", () => {
    expect(outcome([...started, otherError])).toEqual(new Unclassified())
    expect(outcome([...started, otherFailed])).toEqual(new Unclassified())
  })

  it("keeps a clean completed turn Success", () => {
    expect(outcome(codexCompletedLines, exitedWith(0))).toEqual(new Success())
  })

  it("yields to a malformed line and to a signal", () => {
    expect(outcome([...fixtureLines, "not json"])).toEqual(new Unclassified())
    expect(outcome(fixtureLines, killedBy("SIGTERM"))).toEqual(
      new Crashed({ signal: "SIGTERM" }),
    )
  })
})
