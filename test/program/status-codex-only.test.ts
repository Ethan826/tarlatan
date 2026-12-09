// `status` under a Codex-only configuration (coordinator ruling of
// 2026-12-07; Codex editing design, "The pin"): with no Claude pin, the
// pin checks leave Claude out and never read `claude --version`, so a
// machine with no `claude` binary shows no failure and no misleading
// Claude line; the editing profile's pin check stands beside the review
// profile's, and an unverified Codex pin shows as not matching. With both
// pins, both clients are read as before. Counterexample: `claude: false`
// shown for a client no role uses.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { PinVerified } from "../../src/domain/profiles.ts"
import { status } from "../../src/program/status.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { codexOnlyClients } from "./codex-editing-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { pins } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** Status over a configuration pinning only `codex`, Claude unstartable. */
const codexOnlyStatus = (harness: Harness, codex: string): StatusContext => ({
  capabilities: {
    ...harness.status.capabilities,
    readClientVersion: (client) =>
      client === Clients.Claude
        ? Effect.die("claude --version was read")
        : harness.status.capabilities.readClientVersion(client),
  },
  settings: { ...harness.status.settings, pins: { [Clients.Codex]: codex } },
})

const showsCodexOnly = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const report = yield* status(codexOnlyStatus(harness, pins[Clients.Codex]))
    expect(report.pinsMatch).toEqual({ [Clients.Codex]: true })
    expect(report.editingProfile).toEqual({
      configured: pins[Clients.Codex],
      model: "gpt-6.2-sol",
      verified: "codex-cli 0.170.0",
      verifiedModel: "gpt-6.2-sol",
      matches: true,
      trust: new PinVerified(),
    })
    const unverified = yield* status(
      codexOnlyStatus(harness, "codex-cli 0.171.0"),
    )
    expect(unverified.editingProfile.matches).toBe(false)
  })

const readsBoth = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    expect((yield* status(harness.status)).pinsMatch).toEqual({
      [Clients.Claude]: true,
      [Clients.Codex]: true,
    })
  })

describe("status with a Codex-only configuration", () => {
  it.effect("leaves Claude's pin out and never reads its version", () =>
    withHarness({ clients: codexOnlyClients }, showsCodexOnly),
  )
  it.effect("reads both pins when both are configured", () =>
    withHarness({}, readsBoth),
  )
})
