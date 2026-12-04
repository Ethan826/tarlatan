// Malformed stream lines and decoded input shapes leave a clean Claude or Codex
// run Unclassified, and a signal Crashed; `usable` for each role and outcome.
import { describe, it, expect } from "@effect/vitest"
import {
  ClaudeDecoded,
  classifyAttempt,
  usable,
} from "../../src/features/step-outcome.ts"
import { Roles, type Role } from "../../src/domain/roles.ts"
import {
  Unclassified,
  Crashed,
  RateLimited,
  AuthFailed,
  PermissionDenied,
  MaxTurns,
  Success,
  ChangesRequested,
} from "../../src/domain/outcomes.ts"
import { Option, Result } from "effect"
import type { ClaudeResult } from "../../src/format/claude.ts"
import {
  attempt,
  claudeSuccess,
  codex,
  exitedWith,
  killedBy,
} from "./step-outcome-fixtures.ts"

describe("malformed stream lines", () => {
  it("make a clean Claude success Unclassified", () => {
    const client = new ClaudeDecoded({
      result: claudeSuccess.result,
      malformed: ["not JSON: {"],
      rejectedWindows: [],
    })
    expect(
      classifyAttempt(Roles.Implementer, exitedWith(0), attempt(client)),
    ).toEqual(new Unclassified())
  })

  it("make a clean Codex review Unclassified", () => {
    const decoded = attempt(
      codex(true, false, ["malformed error event"]),
      Option.some(Result.succeed([])),
    )
    expect(classifyAttempt(Roles.Reviewer, exitedWith(0), decoded)).toEqual(
      new Unclassified(),
    )
  })

  it("leave a signal Crashed", () => {
    const client = new ClaudeDecoded({
      result: claudeSuccess.result,
      malformed: ["not JSON: {"],
      rejectedWindows: [],
    })
    expect(
      classifyAttempt(Roles.Implementer, killedBy("SIGKILL"), attempt(client)),
    ).toEqual(new Crashed({ signal: "SIGKILL" }))
  })
})

describe("decoded input shapes", () => {
  it("accept the Format decoder's Claude result as it is", () => {
    const fromClaude = (result: ClaudeResult) =>
      new ClaudeDecoded({
        result: Option.some(result),
        malformed: [],
        rejectedWindows: [],
      })
    expect(fromClaude({ type: "result" }).result).toEqual(
      Option.some({ type: "result" }),
    )
  })
})

describe("usable", () => {
  const unusable = [
    new RateLimited({ windows: [] }),
    new AuthFailed(),
    new PermissionDenied(),
    new MaxTurns(),
    new Crashed({ signal: "SIGKILL" }),
    new Unclassified(),
  ]

  it.each([Roles.Implementer, Roles.Corrector])(
    "%s: only Success is usable",
    (role: Role) => {
      expect(usable(role, new Success())).toBe(true)
      expect(usable(role, new ChangesRequested())).toBe(false)
      unusable.forEach((outcome) => {
        expect(usable(role, outcome)).toBe(false)
      })
    },
  )

  it("reviewer: Success and ChangesRequested are usable", () => {
    expect(usable(Roles.Reviewer, new Success())).toBe(true)
    expect(usable(Roles.Reviewer, new ChangesRequested())).toBe(true)
    unusable.forEach((outcome) => {
      expect(usable(Roles.Reviewer, outcome)).toBe(false)
    })
  })
})
