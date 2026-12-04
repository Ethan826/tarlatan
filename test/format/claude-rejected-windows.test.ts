// The usage-limit fields of Claude's result and the rejected windows of a
// stream (dogfood-13 owner ruling 2): `api_error_status`, `api_error_type`
// and `api_error` decode absent or null; the rejected windows are those of
// the last rate_limit_event before the last result line, read by status
// alone, mapped by `wireWindow` and with unknown names ignored.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Result } from "effect"
import { Windows } from "../../src/domain/window.ts"
import {
  type ClaudeResult,
  claudeStreamLine,
  decodeClaudeResult,
} from "../../src/format/claude.ts"
import * as windows from "../../src/format/claude-rejected-windows.ts"
import { eventEnvelope } from "../../src/format/stream-line.ts"
import {
  claudeUsageLimit,
  recordedSuccessResult,
  usageLimitEvent,
  usageLimitResult,
} from "../fixtures/clients/claude-usage-limit.ts"

/** The rejected windows of these stream lines, each parsed once as an event
 * envelope; a line that does not parse is left out. */
const claudeRejectedWindows = (lines: ReadonlyArray<string>) =>
  windows.claudeRejectedWindows(
    Arr.getSomes(
      Arr.map(lines, (line) => Result.getSuccess(eventEnvelope(line))),
    ),
  )

/** A rate_limit_event line with these `unifiedWindows`. */
const eventWith = (unifiedWindows: unknown) =>
  JSON.stringify({
    type: "rate_limit_event",
    rate_limit_info: { status: "allowed", unifiedWindows },
  })

/** An allowed five-hour window. */
const allowedEvent = eventWith({
  five_hour: { status: "allowed", utilization: 0.2 },
})

describe("Claude's result api_error fields", () => {
  it("decode null, as an ordinary recorded result carries them", () => {
    expect(
      Result.isSuccess(decodeClaudeResult(JSON.parse(recordedSuccessResult))),
    ).toBe(true)
  })

  it("decode absent", () => {
    expect(
      Result.isSuccess(
        decodeClaudeResult({
          type: "result",
          subtype: "success",
          is_error: false,
        }),
      ),
    ).toBe(true)
  })

  it("decode the usage-limit values", () => {
    const errorFields = (result: ClaudeResult) => [
      result.api_error_status,
      result.api_error_type,
      result.api_error,
    ]
    expect(
      Result.map(decodeClaudeResult(JSON.parse(usageLimitResult)), errorFields),
    ).toEqual(Result.succeed([429, "rate_limit_error", "usage_limit_reached"]))
  })

  it("make a result with a non-numeric status malformed", () => {
    expect(
      Result.isFailure(
        claudeStreamLine('{"type": "result", "api_error_status": "429"}'),
      ),
    ).toBe(true)
  })
})

describe("claudeRejectedWindows", () => {
  it("is the five-hour window for the recorded cut-off stream", () => {
    expect(claudeRejectedWindows(claudeUsageLimit.lines)).toEqual([
      Windows.FiveHour,
    ])
  })

  it("is empty when a later allowed event follows the rejected one", () => {
    expect(
      claudeRejectedWindows([usageLimitEvent, allowedEvent, usageLimitResult]),
    ).toEqual([])
  })

  it("reads the event before the last result, not the first", () => {
    const lines = [
      allowedEvent,
      recordedSuccessResult,
      usageLimitEvent,
      usageLimitResult,
    ]
    expect(claudeRejectedWindows(lines)).toEqual([Windows.FiveHour])
  })

  it("ignores a rejected event after the last result", () => {
    expect(
      claudeRejectedWindows([allowedEvent, usageLimitResult, usageLimitEvent]),
    ).toEqual([])
  })

  it("is empty with no result line", () => {
    expect(claudeRejectedWindows([usageLimitEvent])).toEqual([])
  })

  it("maps seven_day to weekly, after the five-hour window", () => {
    const both = eventWith({
      seven_day: { status: "rejected" },
      five_hour: { status: "rejected" },
    })
    expect(claudeRejectedWindows([both, usageLimitResult])).toEqual([
      Windows.FiveHour,
      Windows.Weekly,
    ])
    const weekly = eventWith({
      seven_day: { status: "rejected", utilization: 1 },
    })
    expect(claudeRejectedWindows([weekly, usageLimitResult])).toEqual([
      Windows.Weekly,
    ])
  })

  it("ignores an unknown window name", () => {
    const unknown = eventWith({
      seven_day_opus: { status: "rejected" },
      five_hour: { status: "allowed" },
    })
    expect(claudeRejectedWindows([unknown, usageLimitResult])).toEqual([])
  })

  it("reads status independently of utilization", () => {
    const outOfRange = eventWith({
      five_hour: { status: "rejected", utilization: 1.5 },
    })
    expect(claudeRejectedWindows([outOfRange, usageLimitResult])).toEqual([
      Windows.FiveHour,
    ])
  })

  it(
    "gives no window for a last event that does not decode, and the line " +
      "stays well formed",
    () => {
      const undecodable = '{"type": "rate_limit_event", "rate_limit_info": 7}'
      expect(
        claudeRejectedWindows([usageLimitEvent, undecodable, usageLimitResult]),
      ).toEqual([])
      expect(Result.isSuccess(claudeStreamLine(undecodable))).toBe(true)
    },
  )

  it("counts a result line that does not decode as the last result", () => {
    expect(
      claudeRejectedWindows([
        usageLimitEvent,
        '{"type": "result", "is_error": "x"}',
      ]),
    ).toEqual([Windows.FiveHour])
  })
})
