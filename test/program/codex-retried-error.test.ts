// The verdict fix (Codex editing design, "Stream, handoff, cost and
// outcome"; owner, D13 of 2026-12-07): Codex emits a top-level `error`
// event for every error notification, a retried one included, and its own
// exit status ignores a retried error (SOURCE `exec/src/lib.rs:1422-1427`).
// A run is clean when a turn completed, no `turn.failed` came and the exit
// code is 0, whatever `error` events it holds, for every role; a
// usage-limit message is still `RateLimited`. No recorded stream holds a
// retried error yet, so the lines follow the source's event shape: the
// event carries only `message`.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { StdoutLine } from "../../src/domain/process.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { classifyAttempt } from "../../src/features/step-outcome.ts"
import { codexDecoded } from "../../src/program/client-output.ts"
import {
  codexThreadId,
  threadStartedLine,
} from "../fixtures/clients/codex-events.ts"
import { exitedWith } from "../fixtures/clients/fake-client.ts"

const started = threadStartedLine(codexThreadId)
const reconnecting = '{"type":"error","message":"Reconnecting... 1/5"}'
const completed = '{"type":"turn.completed","usage":{"input_tokens":1}}'
const failed = '{"type":"turn.failed","error":{"message":"stream gone"}}'
const usageLimit =
  '{"type":"error","message":"You\'ve hit your usage limit. Try later."}'
const usageLimitFailed =
  '{"type":"turn.failed","error":{"message":"You\'ve hit your usage ' +
  'limit. Try later."}}'

/** Text lines as the starter streams them. */
const asLines = (lines: ReadonlyArray<string>): ReadonlyArray<StdoutLine> =>
  lines.map((line) => Result.succeed(line))

/** `role`'s outcome from Codex's lines and `code`, with empty findings. */
const outcome = (role: Role, lines: ReadonlyArray<string>, code: number) =>
  classifyAttempt(role, exitedWith(code), {
    client: codexDecoded(asLines(lines)),
    findings: Option.some(Result.succeed([])),
  })

const roles = [Roles.Implementer, Roles.Corrector, Roles.Reviewer]

describe("a Codex run with a retried error (D13)", () => {
  it.each(roles)(
    "is Success for %s when the turn then completed with exit 0",
    (role) => {
      expect(outcome(role, [started, reconnecting, completed], 0)).toEqual(
        new Success(),
      )
    },
  )

  it("reads every error event as a non-failure, however many", () => {
    const lines = [started, reconnecting, reconnecting, completed]
    expect(outcome(Roles.Implementer, lines, 0)).toEqual(new Success())
  })

  it("is Unclassified with exit 1, completed turn or not", () => {
    expect(outcome(Roles.Implementer, [started, completed], 1)).toEqual(
      new Unclassified(),
    )
    expect(
      outcome(Roles.Implementer, [started, reconnecting, completed], 1),
    ).toEqual(new Unclassified())
  })

  it("is Unclassified when no turn completed, even with exit 0", () => {
    expect(outcome(Roles.Implementer, [started, reconnecting], 0)).toEqual(
      new Unclassified(),
    )
  })

  it("is Unclassified when a turn failed, even after one completed", () => {
    const lines = [started, reconnecting, completed, failed]
    expect(outcome(Roles.Implementer, lines, 0)).toEqual(new Unclassified())
  })

  it("is RateLimited for a usage-limit error and turn.failed", () => {
    const lines = [usageLimit, usageLimitFailed]
    expect(outcome(Roles.Implementer, lines, 1)).toEqual(
      new RateLimited({ windows: [] }),
    )
  })

  it("is RateLimited for a usage-limit error after a completed turn", () => {
    const lines = [started, completed, usageLimit]
    expect(outcome(Roles.Reviewer, lines, 0)).toEqual(
      new RateLimited({ windows: [] }),
    )
  })
})
