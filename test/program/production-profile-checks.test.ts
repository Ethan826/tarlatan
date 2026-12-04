// Claude's editing profile through the production composition (batch
// review B03): configured check commands reach the profile and the brief
// alike, and a refused check command fails the configuration's decoding.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { cli, failureTag } from "./production-harness-run.ts"
import {
  configOf,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { recorded } from "./production-harness-ledger.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import {
  gitDirectoriesOf,
  expectedProfile,
  implementedOver,
} from "./production-profile-fixtures.ts"

/** The check commands one case configures (dogfood-3b). */
const configuredCommands = ["bun run verify", "bun run test"]

const checkCommandsReachProfileAndBrief = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, { checkCommands: configuredCommands }),
      )
      yield* implementedOver(layout, "{}")
      const expected = expectedProfile(
        layout.supervisor,
        yield* gitDirectoriesOf(layout),
      )
      const allow = [
        ...expected.permissions.allow,
        "Bash(bun run verify)",
        "Bash(bun run test)",
      ]
      const withCommands = {
        ...expected,
        permissions: { ...expected.permissions, allow },
      }
      expect(
        JSON.parse(recorded(layout, "claude-settings-received") ?? ""),
      ).toEqual(withCommands)
      expect(recorded(layout, "claude-argv")).toContain(
        "each exactly as written: `bun run verify`, `bun run test`. They " +
          "run in the Bash sandbox",
      )
    }),
  )

const refusedCheckCommandFailsDecoding = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(layout, configOf(layout, { checkCommands: ["git log"] }))
      const run = yield* cli(layout, ["worktree", "create"])
      expect([run.status, failureTag(run)]).toEqual([1, "ConfigUndecodable"])
    }),
  )

describe("Claude's editing profile in production", () => {
  it.effect(
    "configured check commands reach the profile and the brief alike",
    checkCommandsReachProfileAndBrief,
    endToEndMillis,
  )
  it.effect(
    "a refused check command fails the configuration's decoding",
    refusedCheckCommandFailsDecoding,
    endToEndMillis,
  )
})
