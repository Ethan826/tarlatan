// Shared values of the configuration tests: the client pins, a configuration
// file and its decoding.
// Split from tarlatan-config.test.ts; its full header is in
// tarlatan-config.test.ts.
import { waxwingRootLine } from "../../src/domain/attribute-allowance.ts"
import { Clients } from "../../src/domain/clients.ts"
import { decodeTarlatanConfig } from "../../src/format/tarlatan-config.ts"

export const pins = {
  [Clients.Claude]: "2.1.328 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}

export const file = (overrides: Record<string, unknown> = {}) => ({
  projectId: "tarlatan",
  stateDir: "/state",
  ownerCheckout: "/owner",
  supervisor: { path: "/state/worktree", name: "assisted" },
  attributeAllowance: { rootLines: [waxwingRootLine] },
  pins,
  ...overrides,
})

export const decoded = (value: unknown) =>
  decodeTarlatanConfig(JSON.stringify(value))
