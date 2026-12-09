// Review mxfj0i23 F2: Features, not Program, decides which failure ended a
// Codex run, from Format's failure evidence in stream order. The last
// `turn.failed` that carries a message decides; a `turn.failed` with no
// message names no cause, so the last `error` decides (F1); with no
// `turn.failed`, the last `error` decides. Counterexamples: the first
// failure consulted; a message-free `turn.failed` hiding the refusal; an
// earlier refusal winning over a later `turn.failed` naming another cause.
import { describe, expect, it } from "@effect/vitest"
import type { CodexFailure } from "../../src/domain/codex-failure.ts"
import { modelRefused } from "../../src/features/model-refused.ts"
import { CodexDecoded } from "../../src/features/step-outcome.ts"
import { exitedWith } from "./step-outcome-fixtures.ts"

const refusedError: CodexFailure = {
  endsTurn: false,
  carriesMessage: true,
  modelRefused: true,
}
const otherError: CodexFailure = { ...refusedError, modelRefused: false }
const refusedFailed: CodexFailure = { ...refusedError, endsTurn: true }
const otherFailed: CodexFailure = { ...otherError, endsTurn: true }
const bareFailed: CodexFailure = {
  endsTurn: true,
  carriesMessage: false,
  modelRefused: false,
}

/** Whether a failed run with these failures, in order, refused the model. */
const refused = (failures: ReadonlyArray<CodexFailure>) =>
  modelRefused(
    new CodexDecoded({
      turnCompleted: false,
      turnFailed: failures.some((failure) => failure.endsTurn),
      usageLimitReported: false,
      failures,
      malformed: [],
    }),
    exitedWith(1),
  )

describe("the failure that ended a Codex run (review F2)", () => {
  it("is the last turn.failed that carries a message", () => {
    expect(refused([refusedError, refusedFailed])).toBe(true)
    expect(refused([otherError, refusedFailed])).toBe(true)
    expect(refused([refusedError, otherFailed])).toBe(false)
    expect(refused([refusedFailed, otherFailed])).toBe(false)
    expect(refused([otherFailed, refusedFailed])).toBe(true)
  })
  it("is the last error when the turn.failed carries no message", () => {
    expect(refused([refusedError, bareFailed])).toBe(true)
    expect(refused([otherError, refusedError, bareFailed])).toBe(true)
    expect(refused([refusedError, otherError, bareFailed])).toBe(false)
    expect(refused([bareFailed])).toBe(false)
  })
  it("is the last error when no turn failed", () => {
    expect(refused([refusedError])).toBe(true)
    expect(refused([otherError, refusedError])).toBe(true)
    expect(refused([refusedError, otherError])).toBe(false)
    expect(refused([])).toBe(false)
  })
})
