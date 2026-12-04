import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Result } from "effect"
import {
  codexThreadStarts,
  decodeCodexEvent,
  decodeCodexRateLimitsResponse,
} from "../../src/format/codex.ts"

// Fixtures are hand-written from the event names the design cites
// (thread.started, turn.started, turn.completed with usage, turn.failed,
// error) and from the app-server method account/rateLimits/read (used
// percent, window length, reset time). They are not captured output; the
// inner field names are unverified until live test L2.
const events = [
  { type: "thread.started", thread_id: "01a212e5-5268-75a3-a85b-dfc74e647ccd" },
  { type: "turn.started" },
  { type: "turn.completed", usage: { input_tokens: 10, output_tokens: 2 } },
  { type: "turn.failed", error: { message: "rate limited" } },
  { type: "error", message: "stream disconnected" },
]

describe("Codex exec --json events", () => {
  it.each(events)("decodes %j", (event) => {
    expect(Result.isSuccess(decodeCodexEvent(event))).toBe(true)
  })

  it("decodes turn.completed without usage (usage is optional)", () => {
    expect(Result.isSuccess(decodeCodexEvent({ type: "turn.completed" }))).toBe(
      true,
    )
  })

  it.each([
    { type: "turn.completed", usage: "many" },
    { type: "turn.failed", error: 7 },
    { type: "error", message: 7 },
    { type: "item.completed" },
    { turn: "started" },
  ])("rejects %j", (event) => {
    expect(Result.isFailure(decodeCodexEvent(event))).toBe(true)
  })
})

// The thread id (dogfood-9 owner ruling 7): only Codex's id shape, a whole
// lower-case UUID, so nothing from the stream can reach a path unchecked,
// and no fragment of a real id, which every rollout of that id ends in,
// can pass for an id of its own (review D9-REVIEW-12).

/** The length of a whole UUID, in characters. */
const uuidLength = 36

/** One character past a whole UUID. */
const tooLongThreadId = uuidLength + 1

/** The longest thread id the decoder accepted before review D9-REVIEW-12, in
 * characters. */
const formerLongestThreadId = 64

/** `count` hexadecimal digits `a`. */
const digitsOf = (count: number) => Arr.join(Arr.replicate("a", count), "")

/** A real thread id, from the raw output the task cites. */
const realThreadId = "01a212e5-5268-75a3-a85b-dfc74e647ccd"

describe("thread.started's thread_id", () => {
  it.each([
    { type: "thread.started" },
    { type: "thread.started", thread_id: 7 },
    { type: "thread.started", thread_id: "" },
    { type: "thread.started", thread_id: "../../etc/passwd" },
    { type: "thread.started", thread_id: "01a212e5/5268" },
    { type: "thread.started", thread_id: "01a212e5-5268.jsonl" },
    { type: "thread.started", thread_id: "01A212E5-5268" },
    { type: "thread.started", thread_id: "-01a212e5" },
    { type: "thread.started", thread_id: "01a212e5--5268" },
    { type: "thread.started", thread_id: "*" },
    { type: "thread.started", thread_id: digitsOf(tooLongThreadId) },
    { type: "thread.started", thread_id: digitsOf(uuidLength) },
    { type: "thread.started", thread_id: "0" },
    { type: "thread.started", thread_id: digitsOf(formerLongestThreadId) },
    { type: "thread.started", thread_id: "dfc74e647ccd" },
    { type: "thread.started", thread_id: "a85b-dfc74e647ccd" },
    { type: "thread.started", thread_id: "75a3-a85b-dfc74e647ccd" },
    { type: "thread.started", thread_id: "5268-75a3-a85b-dfc74e647ccd" },
    {
      type: "thread.started",
      thread_id: "01a212e5-5268-75a3-a85b-dfc74e647cc",
    },
    {
      type: "thread.started",
      thread_id: "01a212e5-5268-75a3-a85b-dfc74e647ccd0",
    },
    {
      type: "thread.started",
      thread_id: "001a212e5-5268-75a3-a85b-dfc74e647ccd",
    },
    {
      type: "thread.started",
      thread_id: "01a212e55268-75a3-a85b-dfc74e647ccd",
    },
    { type: "thread.started", thread_id: `${realThreadId}\n` },
  ])("rejects %j", (event) => {
    expect(Result.isFailure(decodeCodexEvent(event))).toBe(true)
  })

  it.each([
    realThreadId,
    "00000000-0000-0000-0000-000000000000",
    "ffffffff-ffff-ffff-ffff-ffffffffffff",
  ])("accepts %s", (threadId) => {
    expect(
      Result.isSuccess(
        decodeCodexEvent({ type: "thread.started", thread_id: threadId }),
      ),
    ).toBe(true)
  })
})

describe("codexThreadStarts", () => {
  const id = "01a212e5-5268-75a3-a85b-dfc74e647ccd"

  it(
    "reads the id of every thread.started line, in order, and passes over " +
      "every other line",
    () => {
      const lines = [
        `{"type":"thread.started","thread_id":"${id}"}`,
        '{"type": "turn.started"}',
        "not JSON",
        '{"type": "turn.completed"}',
        `{"type": "thread.started", "thread_id": "${id}"}`,
      ]
      expect(codexThreadStarts(lines)).toEqual([
        Result.succeed(id),
        Result.succeed(id),
      ])
    },
  )

  it(
    "reports a thread.started line whose id holds a path separator, naming " +
      "the line",
    () => {
      const line = '{"type":"thread.started","thread_id":"../../owner/.codex"}'
      const [read] = codexThreadStarts([line])
      expect(read !== undefined && Result.isFailure(read)).toBe(true)
      expect(
        read !== undefined && Result.isFailure(read) ? read.failure : "",
      ).toContain(line)
    },
  )

  it("reports a thread.started line without an id", () => {
    const [read] = codexThreadStarts(['{"type":"thread.started"}'])
    expect(read !== undefined && Result.isFailure(read)).toBe(true)
  })

  it("finds none in a stream with no thread.started line", () => {
    expect(codexThreadStarts(['{"type": "turn.completed"}'])).toEqual([])
  })
})

describe("Codex account/rateLimits/read response", () => {
  const response = {
    rateLimits: {
      primary: {
        usedPercent: 42,
        windowDurationMins: 300,
        resetsAt: 1_900_000,
      },
      secondary: { usedPercent: 7, windowDurationMins: 10_080 },
    },
  }

  it("decodes a response with both windows", () => {
    expect(Result.isSuccess(decodeCodexRateLimitsResponse(response))).toBe(true)
  })

  it("decodes an empty response (every field optional)", () => {
    expect(Result.isSuccess(decodeCodexRateLimitsResponse({}))).toBe(true)
  })

  it("rejects a non-numeric usedPercent and a non-object rateLimits", () => {
    const text = { rateLimits: { primary: { usedPercent: "42" } } }
    expect(Result.isFailure(decodeCodexRateLimitsResponse(text))).toBe(true)
    expect(
      Result.isFailure(decodeCodexRateLimitsResponse({ rateLimits: 1 })),
    ).toBe(true)
  })
})
