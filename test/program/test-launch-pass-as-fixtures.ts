// Fixtures of the dogfood-36 launch tests: a configuration file's text with
// the test commands a test names, and production's test commands for it,
// read by `readConfiguration` and made settings by `wiringOf` and
// `settingsOf`, so the value a launch gets is the one production decodes.
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import {
  settingsOf,
  wiringOf,
} from "../../src/program/production-capabilities.ts"
import {
  readConfiguration,
  targetOf,
} from "../../src/program/production-target.ts"
import { type Harness } from "./session-harness-types.ts"

/** The package-form command's example. */
export const goExample = "app/a/a_test.sh"

/** A package-form command, with an example, as the configuration holds it. */
export const goEntry = {
  name: "go",
  command: ["/bin/echo"],
  files: ["app/**/*_test.sh"],
  timeLimitSeconds: 60,
  maxFiles: 2,
  passAs: "package",
  example: goExample,
}

/** A files-form command without the key, as a 0.3.5 configuration holds it. */
export const unitEntry = {
  name: "unit",
  command: ["/bin/echo"],
  files: ["t/*.sh"],
  timeLimitSeconds: 60,
  maxFiles: 1,
}

/** A files-form command that names the form. */
export const scriptEntry = {
  name: "script",
  command: ["/bin/echo"],
  files: ["s/*.sh"],
  timeLimitSeconds: 30,
  maxFiles: 3,
  passAs: "files",
}

/** A configuration file's text with `testCommands`. */
export const configTextWith = (testCommands: ReadonlyArray<unknown>) =>
  JSON.stringify({
    projectId: "tarlatan",
    stateDir: "/state",
    ownerCheckout: "/owner",
    supervisor: { path: "/state/worktree", name: "assisted" },
    attributeAllowance: { rootLines: [] },
    pins: {
      claude: "2.1.331 (Claude Code)",
      codex: "codex-cli 0.170.0",
    },
    testCommands,
  })

/** The settings' reads; these tests read neither through them. */
const rootReads = {
  workingDirectory: Effect.succeed("/"),
  userId: Effect.succeed(0),
}

/**
 * Production's test commands for a configuration holding `testCommands`,
 * written under `harness`.
 */
export const productionCommands = (
  harness: Harness,
  testCommands: ReadonlyArray<unknown>,
) =>
  Effect.gen(function* () {
    const configPath = `${harness.dir}/tarlatan.json`
    writeFileSync(configPath, configTextWith(testCommands))
    const config = yield* readConfiguration(configPath)
    const target = targetOf(config, {
      stateDir: config.stateDir,
      ownerCheckout: config.ownerCheckout,
      supervisor: config.supervisor.path,
      ledgerDir: `${harness.dir}/ledger`,
    })
    const wiring = wiringOf(config, target, `${harness.dir}/git-home`, {})
    return settingsOf(config, wiring, rootReads).testCommands
  })
