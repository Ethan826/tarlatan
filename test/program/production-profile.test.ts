// Claude's editing profile through the production composition (batch
// review B03; owner ruling of 2026-11-20): tarlatan writes the settings
// file itself, from the fixed template bound to the recorded supervisor
// worktree, publishes it in the state directory before admission, and
// launches Claude with exactly those bytes. The configuration cannot
// name a settings file. A file planted at the published path beforehand,
// empty or with the sandbox off, is replaced before the launch.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { productionDraftAt } from "./findings-draft-fixture.ts"
import { recorded } from "./production-harness-ledger.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import {
  gitDirectoriesOf,
  expectedProfile,
  publishedPath,
  implementedOver,
} from "./production-profile-fixtures.ts"

/** The argument after `--settings` in the fake Claude's recorded argv. */
const settingsArgument = (layout: Layout) => {
  const words = (recorded(layout, "claude-argv") ?? "").split("\n")
  return words[words.indexOf("--settings") + 1]
}

const launchedWithProfile = (planted: string) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedOver(layout, planted)
      const received = recorded(layout, "claude-settings-received")
      expect(settingsArgument(layout)).toBe(publishedPath(layout))
      expect(received).toBe(readFileSync(publishedPath(layout), "utf8"))
      expect(JSON.parse(received ?? "")).toEqual(
        expectedProfile(layout.supervisor, yield* gitDirectoriesOf(layout)),
      )
    }),
  )

const settingsPathRefused = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeFileSync(`${layout.root}/settings.json`, "{}")
      writeConfig(
        layout,
        configOf(layout, { claudeSettings: `${layout.root}/settings.json` }),
      )
      const run = yield* cli(layout, ["worktree", "create"])
      expect(run.status).toBe(1)
      expect(failureTag(run)).toBe("ConfigUndecodable")
    }),
  )

/** A review that asks for one change. */
const oneFinding =
  'One problem.\n\n```json\n[{"id": "F1", "severity": "major", "file": ' +
  '"a.txt", "summary": "Wrong."}]\n```\n'

const correctionUsesProfile = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implementedOver(layout, "{}")
      yield* succeeded(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout, { env: { FAKE_MESSAGE: oneFinding } }),
      )
      const findings = `${layout.root}/findings.md`
      yield* productionDraftAt(layout, findings, "Fix it.\n")
      writeFileSync(publishedPath(layout), '{"sandbox": {"enabled": false}}')
      yield* succeeded(layout, [
        "correct",
        "--findings",
        `${layout.root}/findings.md`,
        "--waive",
        "--attest",
      ])
      expect(recorded(layout, "claude-launches")).toBe("ran\nran\n")
      const directories = yield* gitDirectoriesOf(layout)
      expect(
        JSON.parse(recorded(layout, "claude-settings-received") ?? ""),
      ).toEqual(expectedProfile(layout.supervisor, directories))
    }),
  )

const refusedPublishesNothing = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      writeFileSync(publishedPath(layout), "{}")
      const run = yield* cli(layout, ["review", "--waive", "--attest"])
      expect(run.status).toBe(1)
      expect(readFileSync(publishedPath(layout), "utf8")).toBe("{}")
    }),
  )

describe("Claude's editing profile in production", () => {
  it.effect(
    "the configuration cannot name a settings file",
    settingsPathRefused,
    endToEndMillis,
  )
  it.effect(
    "implement launches with the generated profile, replacing an empty " +
      "planted file",
    launchedWithProfile("{}"),
    endToEndMillis,
  )
  it.effect(
    "implement launches with the generated profile, replacing a planted " +
      "file with the sandbox off",
    launchedWithProfile(
      '{"sandbox": {"enabled": false}, "permissions": {"allow": ' +
        '["Edit(//elsewhere/**)"]}}',
    ),
    endToEndMillis,
  )
  it.effect(
    "correct launches with the generated profile too",
    correctionUsesProfile,
    endToEndMillis,
  )
  it.effect(
    "a command the rules refuse publishes no profile",
    refusedPublishesNothing,
    endToEndMillis,
  )
})
