// Decoding a client's stdout for classification (review item B13): a
// line that is not JSON, is not an event object, or is an outcome-bearing
// event that does not decode makes the attempt `Unclassified`, which is
// close-only. Event types that bear no outcome are passed over, so the
// ordinary extra items of either vendor's stream leave a run usable.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  Crashed,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { StdoutLine } from "../../src/domain/process.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import { classifyAttempt } from "../../src/features/step-outcome.ts"
import { claudeDecoded, codexDecoded } from "../../src/program/client-output.ts"
import { claudeRateLimited } from "../fixtures/clients/claude-rate-limited.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  claudeUsageLimit,
  recordedSuccessResult,
  usageLimitEvent,
  usageLimitFields,
  usageLimitResult,
} from "../fixtures/clients/claude-usage-limit.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { exitedWith, killedBy } from "../fixtures/clients/fake-client.ts"

/** Text lines as the starter streams them. */
const asLines = (lines: ReadonlyArray<string>): ReadonlyArray<StdoutLine> =>
  lines.map((line) => Result.succeed(line))

/** An implementer's outcome from Claude's lines, with exit code 0. */
const claudeOutcome = (lines: ReadonlyArray<string>) =>
  classifyAttempt(Roles.Implementer, exitedWith(0), {
    client: claudeDecoded(asLines(lines)),
    findings: Option.none(),
  })

/**
 * A reviewer's outcome from Codex's lines, with exit code 0 and an empty
 * findings block.
 */
const codexOutcome = (lines: ReadonlyArray<string>) =>
  classifyAttempt(Roles.Reviewer, exitedWith(0), {
    client: codexDecoded(asLines(lines)),
    findings: Option.some(Result.succeed([])),
  })

describe("Claude's stream-json", () => {
  it("is Success for the recorded successful run", () => {
    expect(claudeOutcome(claudeSuccess.lines)).toEqual(new Success())
  })

  it("is Unclassified when a line after the success result is not JSON", () => {
    expect(
      claudeOutcome([...claudeSuccess.lines, '{"type": "result", "subtype"']),
    ).toEqual(new Unclassified())
  })

  it("is Unclassified when a result event does not decode", () => {
    const malformed =
      '{"type": "result", "subtype": "success", "is_error": "no"}'
    expect(claudeOutcome([malformed, ...claudeSuccess.lines])).toEqual(
      new Unclassified(),
    )
  })

  it.each(["42", '"result"', "[]", '{"subtype": "success"}', '{"type": 7}'])(
    "is Unclassified when a line is %s, which is not an event object",
    (line) => {
      expect(claudeOutcome([...claudeSuccess.lines, line])).toEqual(
        new Unclassified(),
      )
    },
  )

  it("stays Success with extra events that bear no outcome", () => {
    const extra = [
      '{"type": "user", "message": {"role": "user"}}',
      '{"type": "system", "subtype": "compact_boundary"}',
      '{"type": "stream_event", "event": {"type": "content_block_delta"}}',
    ]
    expect(claudeOutcome([...extra, ...claudeSuccess.lines])).toEqual(
      new Success(),
    )
  })
})

describe("Claude's usage-limit cutoff (dogfood-13)", () => {
  /** An implementer's outcome from Claude's lines, with `exit`. */
  const outcomeWith = (
    lines: ReadonlyArray<string>,
    exit = claudeUsageLimit.exit,
  ) =>
    classifyAttempt(Roles.Implementer, exit, {
      client: claudeDecoded(asLines(lines)),
      findings: Option.none(),
    })

  /** The cut-off stream with the result's fields changed by `fields`. */
  const withResult = (fields: Record<string, unknown>) => [
    ...claudeUsageLimit.lines.slice(0, -1),
    JSON.stringify({ ...usageLimitFields, ...fields }),
  ]

  it(
    "keeps a recorded successful result with a null api_error_status " +
      "Success",
    () => {
      expect(
        claudeOutcome([
          ...claudeSuccess.lines.slice(0, -1),
          recordedSuccessResult,
        ]),
      ).toEqual(new Success())
    },
  )

  it(
    "is RateLimited with the five-hour window for the recorded cut-off " +
      "stream",
    () => {
      expect(outcomeWith(claudeUsageLimit.lines)).toEqual(
        new RateLimited({ windows: [Windows.FiveHour] }),
      )
    },
  )

  it.each([
    { api_error: "overloaded_error" },
    { api_error_status: 500 },
    { api_error_type: "api_error" },
  ])("is Unclassified when the result has %o", (fields) => {
    expect(outcomeWith(withResult(fields))).toEqual(new Unclassified())
  })

  it(
    "is Success when the last event before a result that is not an error " +
      "rejected the run",
    () => {
      const lines = [
        ...claudeSuccess.lines.slice(0, 2),
        usageLimitEvent,
        ...claudeSuccess.lines.slice(3),
      ]
      expect(claudeDecoded(asLines(lines)).rejectedWindows).toEqual([
        Windows.FiveHour,
      ])
      expect(claudeOutcome(lines)).toEqual(new Success())
    },
  )

  it("is RateLimited with no window when a later event allowed the run", () => {
    const allowed = claudeSuccess.lines[2] ?? ""
    expect(outcomeWith([usageLimitEvent, allowed, usageLimitResult])).toEqual(
      new RateLimited({ windows: [] }),
    )
  })

  it("is Crashed when a signal ended the leader", () => {
    expect(outcomeWith(claudeUsageLimit.lines, killedBy("SIGTERM"))).toEqual(
      new Crashed({ signal: "SIGTERM" }),
    )
  })

  it("is Unclassified with a malformed line", () => {
    expect(outcomeWith([...claudeUsageLimit.lines, "not JSON"])).toEqual(
      new Unclassified(),
    )
  })

  it("leaves the rejected event without a 429 result Unclassified", () => {
    expect(
      outcomeWith(claudeRateLimited.lines, claudeRateLimited.exit),
    ).toEqual(new Unclassified())
  })
})

describe("Codex's --json events", () => {
  it("is Success for the recorded completed turn", () => {
    expect(codexOutcome(codexCompletedLines)).toEqual(new Success())
  })

  it(
    "is Unclassified when a known error event after turn.completed does " +
      "not decode",
    () => {
      expect(
        codexOutcome([
          ...codexCompletedLines,
          '{"type": "error", "message": 7}',
        ]),
      ).toEqual(new Unclassified())
    },
  )

  it("is Unclassified when a line is not JSON", () => {
    expect(codexOutcome([...codexCompletedLines, "turn.completed"])).toEqual(
      new Unclassified(),
    )
  })

  it("is Unclassified when a turn.completed event does not decode", () => {
    const malformed = '{"type": "turn.completed", "usage": 5}'
    expect(codexOutcome([...codexCompletedLines, malformed])).toEqual(
      new Unclassified(),
    )
  })

  it("stays Success with extra item events that bear no outcome", () => {
    const extra = [
      '{"type": "item.started", "item": {"id": "item_0", "type": ' +
        '"command_execution"}}',
      '{"type": "item.updated", "item": {"id": "item_0"}}',
    ]
    expect(codexOutcome([...extra, ...codexCompletedLines])).toEqual(
      new Success(),
    )
  })
})
