// Shared steps of the production target-binding tests: the other
// owner's target, supervisor, project, policy and ledger, and the commands
// that act on the target.
// Split from production-binding.test.ts; its full header is in
// production-binding.test.ts.
import { Effect } from "effect"
import { mkdirSync } from "node:fs"
import { makeRepo } from "../runtime/git-repo.ts"
import { configOf, type Layout } from "./production-harness-layout.ts"

/**
 * One change to the configuration, made in a copy that keeps the state
 * directory.
 */
export type Change = (
  layout: Layout,
) => Effect.Effect<Record<string, unknown>, unknown>

export const otherTarget: Change = (layout) =>
  Effect.as(
    makeRepo(layout.root, "owner2"),
    configOf(layout, { ownerCheckout: `${layout.root}/owner2` }),
  )

export const otherSupervisorPath: Change = (layout) =>
  Effect.succeed(
    configOf(layout, {
      supervisor: { path: `${layout.root}/elsewhere`, name: "t" },
    }),
  )

export const otherSupervisorName: Change = (layout) =>
  Effect.succeed(
    configOf(layout, { supervisor: { path: layout.supervisor, name: "u" } }),
  )

export const otherProject: Change = (layout) =>
  Effect.succeed(configOf(layout, { projectId: "beta" }))

export const otherPolicy: Change = (layout) =>
  Effect.succeed(
    configOf(layout, {
      attributeAllowance: { rootLines: ["*.wxw linguist-language=Rust"] },
    }),
  )

export const otherLedger: Change = (layout) =>
  Effect.sync(() => {
    mkdirSync(`${layout.root}/ledger2`)
    return configOf(layout, { ledgerDir: `${layout.root}/ledger2` })
  })

/** The commands that act on the target, each refused under a mismatch. */
export const targetCommands: ReadonlyArray<ReadonlyArray<string>> = [
  ["worktree", "create"],
  ["implement", "--waive"],
  ["review", "--waive", "--attest"],
  ["session", "close", "--finished", "--attest"],
]
