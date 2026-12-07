// `next` judges a Codex editing step by the Codex editor's own checks
// (Codex editing design, "The pin" and "Lifting the refusal"): under a
// Codex policy, `implement`'s line is judged by Codex's pin and holds, and
// refused with `CodexPinUnverified` when the configured Codex pin is not
// the verified editing version, and with `CodexLoginMissing` when the
// Codex home holds no login; with both in order it carries neither.
// Counterexample: a Codex `implement` shown allowed that the command would
// refuse.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { rmSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, NextRefused } from "../../src/domain/next.ts"
import { Implement } from "../../src/domain/session.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { codexOnlyClients } from "./codex-editing-fixtures.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** The refusal tags of `implement`'s line, none when it is allowed. */
const implementRefusals = (harness: Harness, context: StatusContext) =>
  Effect.map(summaryOver(harness, context), (summary) =>
    Option.getOrElse(
      Option.flatMap(
        Arr.findFirst(
          Arr.filter(summary.lines, Schema.is(JudgedCommand)),
          (line) => Schema.is(Implement)(line.command),
        ),
        (line) =>
          Schema.is(NextRefused)(line.verdict)
            ? Option.some(line.verdict.refusals)
            : Option.some<ReadonlyArray<string>>([]),
      ),
      (): ReadonlyArray<string> => ["no implement line"],
    ),
  )

/** `harness.status` with the Codex pin `codex`. */
const pinned = (harness: Harness, codex: string): StatusContext => ({
  ...harness.status,
  settings: {
    ...harness.status.settings,
    pins: { ...harness.status.settings.pins, [Clients.Codex]: codex },
  },
})

const judgesCodexChecks = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const ready = yield* implementRefusals(harness, harness.status)
    expect(ready).not.toContain("CodexPinUnverified")
    expect(ready).not.toContain("CodexLoginMissing")
    const unverified = yield* implementRefusals(
      harness,
      pinned(harness, "codex-cli 0.171.0"),
    )
    expect(unverified).toContain("CodexPinUnverified")
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
    expect(yield* implementRefusals(harness, harness.status)).toContain(
      "CodexLoginMissing",
    )
  })

describe("next for a Codex editor", () => {
  it.effect("judges implement by the Codex editor's checks", () =>
    withHarness({ clients: codexOnlyClients }, judgesCodexChecks),
  )
})
