// The target binding through the production composition (batch review
// B04, and B09 for the ledger): at first use tarlatan records the project
// id, the owner's checkout, the supervisor worktree's path and branch
// name, the ledger and the attribute allowance, canonical, in the state
// directory. A configuration that later names the same state directory
// with any of these changed is refused before any store, launch or git
// command, while `status` and `session close` stay reachable and act on
// the recorded target.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync, symlinkSync, writeFileSync } from "node:fs"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import {
  configOf,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { recorded } from "./production-harness-ledger.ts"

const recordedAtFirstUse = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      expect(
        JSON.parse(readFileSync(`${layout.state}/target-binding.json`, "utf8")),
      ).toEqual({
        projectId: "alpha",
        ownerCheckout: layout.owner,
        supervisor: { path: layout.supervisor, name: "t" },
        ledger: `${layout.ledgerDir}/ledger.sqlite`,
        attributeAllowance: { rootLines: [] },
      })
    }),
  )

const samePathsThroughLinks = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      symlinkSync(layout.owner, `${layout.root}/owner-link`)
      symlinkSync(layout.ledgerDir, `${layout.root}/ledger-link`)
      const linked = configOf(layout, {
        ownerCheckout: `${layout.root}/owner-link`,
        ledgerDir: `${layout.root}/ledger-link`,
      })
      yield* succeeded(layout, ["implement", "--waive"], {
        config: writeConfig(layout, linked, `${layout.root}/linked.json`),
      })
    }),
  )

const checkCommandsNotBound = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const binding = readFileSync(
        `${layout.state}/target-binding.json`,
        "utf8",
      )
      const copied = writeConfig(
        layout,
        configOf(layout, { checkCommands: ["bun run verify"] }),
        `${layout.root}/copied.json`,
      )
      yield* succeeded(layout, ["implement", "--waive"], { config: copied })
      expect(recorded(layout, "claude-launches")).toBe("ran\n")
      expect(readFileSync(`${layout.state}/target-binding.json`, "utf8")).toBe(
        binding,
      )
      expect(binding).not.toContain("checkCommands")
    }),
  )

const damagedBindingKept = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      writeFileSync(`${layout.state}/target-binding.json`, "{}")
      const run = yield* cli(layout, ["implement", "--waive"])
      expect([run.status, failureTag(run)]).toEqual([
        1,
        "TargetBindingUnreadable",
      ])
      expect(readFileSync(`${layout.state}/target-binding.json`, "utf8")).toBe(
        "{}",
      )
      expect(recorded(layout, "claude-launches")).toBeUndefined()
    }),
  )

describe("the target binding in production", () => {
  it.effect(
    "is recorded, canonical, at first use",
    recordedAtFirstUse,
    endToEndMillis,
  )
  it.effect(
    "the same paths named through links are the same target",
    samePathsThroughLinks,
    endToEndMillis,
  )
  it.effect(
    "a damaged binding is refused and kept as it is",
    damagedBindingKept,
    endToEndMillis,
  )
  it.effect(
    "a copied config with other check commands is the same target (dogfood-3b)",
    checkCommandsNotBound,
    endToEndMillis,
  )
})
