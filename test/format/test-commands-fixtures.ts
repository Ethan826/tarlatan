// Shared values of the test-commands tests: the client pins, an entry, the
// decoded commands and the reason a refusal gives.
// Split from test-commands.test.ts; its full header is in
// test-commands.test.ts.
import { expect } from "@effect/vitest"
import { Formatter, Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { decodeTarlatanConfig } from "../../src/format/tarlatan-config.ts"

export const pins = {
  [Clients.Claude]: "2.1.331 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}

const file = (testCommands?: unknown) => ({
  projectId: "tarlatan",
  stateDir: "/state",
  ownerCheckout: "/owner",
  supervisor: { path: "/state/worktree", name: "assisted" },
  attributeAllowance: { rootLines: [] },
  pins,
  ...(testCommands === undefined ? {} : { testCommands }),
})

/** A valid entry, with `overrides` replacing its fields. */
export const entry = (overrides: Record<string, unknown> = {}) => ({
  name: "unit",
  command: ["bun", "--bun", "vitest", "run"],
  files: ["test/**/*.test.ts"],
  timeLimitSeconds: 120,
  ...overrides,
})

export const decodedCommands = (testCommands: unknown) =>
  Result.map(
    decodeTarlatanConfig(JSON.stringify(file(testCommands))),
    (config) => config.testCommands,
  )

/** The reason decoding gives; the test fails when the list decodes. */
export const reasonFor = (testCommands: unknown): string =>
  Result.match(decodeTarlatanConfig(JSON.stringify(file(testCommands))), {
    onSuccess: () =>
      expect.unreachable(`${Formatter.formatJson(testCommands)} decodes`),
    onFailure: (failure) => failure.reason,
  })
