// Dogfood-32 rulings 1 to 3, through the launch: a configuration whose
// test command names an `example` is written to a file, read by
// production's `readConfiguration` and turned into settings by
// production's `wiringOf` and `settingsOf` (F2 of review
// mxg9f0ct-jywtmg), whose `testCommands` `implement` is given; the brief
// the fake client
// received shows the example after the command's call, while the fixed
// launch file and its kept copy hold v0.3.2's shape, every command
// without `example` (the launch file is unchanged, ruling 3). As in
// test-launch-writes.test.ts, every path must lie outside
// `/private/tmp/claude-`, so inside the agent's sandbox this test is
// refused before admission; the owner's check runs it. Counterexamples:
// the example dropped between the configuration and the brief; the
// example written into a launch file.
//
// New behavior, no base stub: at the base the decoder refuses `example`
// as an unknown key, so the test fails at `readConfiguration` with
// `ConfigUndecodable`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { implement } from "../../src/program/implement.ts"
import {
  settingsOf,
  wiringOf,
} from "../../src/program/production-capabilities.ts"
import {
  readConfiguration,
  targetOf,
} from "../../src/program/production-target.ts"
import { keptLaunchPath } from "../../src/program/test-launch.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { firstIntent, opened } from "./session-steps.ts"
import { realStateDir, testContext } from "./test-launch-fixtures.ts"

/** The example the configuration names. */
const example = "t/greeting.sh"

/** The configuration file's text, with one test command and its example. */
const configText = JSON.stringify({
  projectId: "tarlatan",
  stateDir: "/state",
  ownerCheckout: "/owner",
  supervisor: { path: "/state/worktree", name: "assisted" },
  attributeAllowance: { rootLines: [] },
  pins: {
    claude: "2.1.331 (Claude Code)",
    codex: "codex-cli 0.170.0",
  },
  testCommands: [
    {
      name: "unit",
      command: ["/bin/sh"],
      files: ["s/*.sh", "t/*.sh"],
      timeLimitSeconds: 60,
      maxFiles: 1,
      example,
    },
  ],
})

/** A launch file's commands as written, every key kept. */
const WrittenLaunch = Schema.fromJsonString(
  Schema.Struct({
    testCommands: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
  }),
)

/** The keys of every command a launch file holds, as written on disk. */
const commandKeysAt = (path: string) =>
  Effect.map(
    Schema.decodeUnknownEffect(WrittenLaunch)(readFileSync(path, "utf8")),
    (launch) => launch.testCommands.map((command) => Object.keys(command)),
  )

/**
 * The keys of a launch file's command in v0.3.2, and since dogfood-36
 * `passAs`, which the writer always writes (ruling 2).
 */
const v032Keys = [
  "name",
  "command",
  "files",
  "env",
  "timeLimitSeconds",
  "maxFiles",
  "passAs",
]

/** The settings' reads; this test reads neither through them. */
const rootReads = {
  workingDirectory: Effect.succeed("/"),
  userId: Effect.succeed(0),
}

/**
 * The test commands production's settings hold for `configText` written
 * under `harness`: the file read by `readConfiguration`, wired by
 * `wiringOf` and made settings by `settingsOf`, as `production` does once
 * the target is settled. Nothing here starts git or a process.
 */
const productionCommands = (harness: Harness) =>
  Effect.gen(function* () {
    const configPath = `${harness.dir}/tarlatan.json`
    writeFileSync(configPath, configText)
    const config = yield* readConfiguration(configPath)
    const target = targetOf(config, {
      stateDir: config.stateDir,
      ownerCheckout: config.ownerCheckout,
      supervisor: config.supervisor.path,
      ledgerDir: `${harness.dir}/ledger`,
    })
    const home = `${harness.dir}/git-home`
    const wiring = wiringOf(config, target, home, {})
    return settingsOf(config, wiring, rootReads).testCommands
  })

const exampleReachesBrief = (harness: Harness) =>
  Effect.gen(function* () {
    const commands = yield* productionCommands(harness)
    expect(commands[0]?.example).toBe(example)
    yield* opened(harness)
    const context = testContext(harness, { commands })
    const state = realStateDir(harness)
    harness.client.enqueue(claudeSuccess)
    yield* implement(context, { waive: false })
    const intent = yield* firstIntent(harness)
    const sessionId = yield* sessionIdOf(harness)
    const [launch] = harness.client.launches
    const brief = launch?.argv[2] ?? ""
    expect(brief).toContain(
      `Call: \`${state}/tl-test.sh unit <file>...\`; ` +
        `e.g. \`${state}/tl-test.sh unit ${example}\``,
    )
    const kept = keptLaunchPath(state, sessionId, intent.opId)
    expect(yield* commandKeysAt(kept)).toEqual([v032Keys])
    expect(yield* commandKeysAt(`${state}/tl-test.json`)).toEqual([v032Keys])
    expect(readFileSync(kept, "utf8")).not.toContain(example)
    expect(readFileSync(`${state}/tl-test.json`, "utf8")).not.toContain(example)
  })

describe("a test command's example, from the configuration", () => {
  it.effect("reaches the brief and neither launch file (owner's check)", () =>
    withHarness({}, exampleReachesBrief),
  )
})
