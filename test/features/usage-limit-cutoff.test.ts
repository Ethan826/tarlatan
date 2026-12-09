// A usage-limit cutoff in attempt classification (dogfood-13 owner ruling
// 3): a Claude result with `is_error` true, status 429, `rate_limit_error`
// and `usage_limit_reached` is `RateLimited` with the rejected windows,
// whatever the subtype and exit code; a signal and a malformed line come
// first, and every other error result stays `Unclassified`.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  Crashed,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import {
  ClaudeDecoded,
  classifyAttempt,
  CodexDecoded,
  type DecodedAttempt,
} from "../../src/features/step-outcome.ts"
import {
  type ClaudeResultFields,
  isUsageLimitCutoff,
} from "../../src/features/usage-limit-cutoff.ts"

const exitedWith = (code: number) => ({
  code: Option.some(code),
  signal: Option.none<string>(),
})
const killedBy = (signal: string) => ({
  code: Option.none<number>(),
  signal: Option.some(signal),
})
const attempt = (client: DecodedAttempt["client"]): DecodedAttempt => ({
  client,
  findings: Option.none(),
})
const codex = (turnCompleted: boolean, turnFailed: boolean) =>
  new CodexDecoded({
    turnCompleted,
    turnFailed,
    usageLimitReported: false,
    failures: [],
    malformed: [],
  })
const claudeSuccess = new ClaudeDecoded({
  result: Option.some({ subtype: "success", is_error: false }),
  malformed: [],
  rejectedWindows: [],
})

describe("a usage-limit cutoff (dogfood-13)", () => {
  const cutoffFields = {
    subtype: "success",
    is_error: true,
    api_error_status: 429,
    api_error_type: "rate_limit_error",
    api_error: "usage_limit_reached",
  }
  const cutoff = (
    fields: Partial<ClaudeResultFields> = {},
    rejectedWindows = [Windows.FiveHour],
  ) =>
    new ClaudeDecoded({
      result: Option.some({ ...cutoffFields, ...fields }),
      malformed: [],
      rejectedWindows,
    })

  it.each([Roles.Implementer, Roles.Corrector, Roles.Reviewer])(
    "%s: is RateLimited with the rejected windows, whatever the exit code",
    (role: Role) => {
      expect(classifyAttempt(role, exitedWith(1), attempt(cutoff()))).toEqual(
        new RateLimited({ windows: [Windows.FiveHour] }),
      )
      expect(classifyAttempt(role, exitedWith(0), attempt(cutoff()))).toEqual(
        new RateLimited({ windows: [Windows.FiveHour] }),
      )
    },
  )

  it("is RateLimited whatever the subtype, max turns included", () => {
    expect(
      classifyAttempt(
        Roles.Implementer,
        exitedWith(1),
        attempt(cutoff({ subtype: "error_max_turns" })),
      ),
    ).toEqual(new RateLimited({ windows: [Windows.FiveHour] }))
  })

  it("is RateLimited with no windows when the last event rejected none", () => {
    expect(
      classifyAttempt(
        Roles.Implementer,
        exitedWith(1),
        attempt(cutoff({}, [])),
      ),
    ).toEqual(new RateLimited({ windows: [] }))
  })

  it.each([
    { api_error: "overloaded" },
    { api_error: null },
    { api_error_status: 500 },
    { api_error_status: null },
    { api_error_type: "api_error" },
    { is_error: false },
  ])("is Unclassified when one field differs: %o", (fields) => {
    expect(
      classifyAttempt(
        Roles.Implementer,
        exitedWith(1),
        attempt(cutoff(fields)),
      ),
    ).toEqual(new Unclassified())
  })

  it("is not read from the rejected windows alone", () => {
    const success = new ClaudeDecoded({
      result: claudeSuccess.result,
      malformed: [],
      rejectedWindows: [Windows.FiveHour],
    })
    expect(
      classifyAttempt(Roles.Implementer, exitedWith(0), attempt(success)),
    ).toEqual(new Success())
  })

  it("yields to a signal, which is Crashed", () => {
    expect(
      classifyAttempt(
        Roles.Implementer,
        killedBy("SIGTERM"),
        attempt(cutoff()),
      ),
    ).toEqual(new Crashed({ signal: "SIGTERM" }))
  })

  it("yields to a malformed line, which is Unclassified", () => {
    const client = new ClaudeDecoded({
      result: cutoff().result,
      malformed: ["not JSON: {"],
      rejectedWindows: [Windows.FiveHour],
    })
    expect(
      classifyAttempt(Roles.Implementer, exitedWith(1), attempt(client)),
    ).toEqual(new Unclassified())
  })

  it("is never produced for Codex", () => {
    expect(
      classifyAttempt(
        Roles.Implementer,
        exitedWith(1),
        attempt(codex(false, true)),
      ),
    ).toEqual(new Unclassified())
  })
})

describe("isUsageLimitCutoff", () => {
  it("does not need a subtype", () => {
    expect(
      isUsageLimitCutoff({
        is_error: true,
        api_error_status: 429,
        api_error_type: "rate_limit_error",
        api_error: "usage_limit_reached",
      }),
    ).toBe(true)
  })
})
