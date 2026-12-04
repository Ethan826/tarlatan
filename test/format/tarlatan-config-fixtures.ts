import { waxwingRootLine } from "../../src/domain/attributes.ts"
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
