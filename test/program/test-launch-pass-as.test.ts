// Dogfood-36 rulings 2 and 6, through the launch: a configuration with one
// package-form command (with an example) and one files-form command is
// written to a file, read by production's `readConfiguration` and made
// settings by `wiringOf` and `settingsOf`, whose `testCommands`
// `implement` is given. The fixed launch file and its kept copy, as the
// writer wrote them, hold each command's form; while the fake client runs,
// the real `tl-test` (Node on the written launch file) runs both commands,
// whose runner, `/bin/echo`, prints the argv it got: the directory for the
// package form, the file for the files form. The brief the client got
// holds each command's exact line. As in test-launch-writes.test.ts,
// every path must lie outside `/private/tmp/claude-`, so inside the
// agent's sandbox this test is refused before admission; the owner's
// check runs it. Counterexamples: a writer that omits the form; a
// hand-written launch fixture standing in for the writer; the note on a
// files-form command.
//
// New behavior, no base stub: at the base the decoder refuses `passAs` as
// an unknown key, so the test fails at `readConfiguration`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readFileSync } from "node:fs"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { implement } from "../../src/program/implement.ts"
import { keptLaunchPath } from "../../src/program/test-launch.ts"
import {
  baseEnv,
  runBoundMillis,
  tlTestScript,
} from "../facade/tl-test-environment.ts"
import { writeUnder } from "../facade/tl-test-fixture.ts"
import { runBounded } from "../facade/tl-test-running.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { firstIntent, opened } from "./session-steps.ts"
import { realStateDir, testContext } from "./test-launch-fixtures.ts"
import {
  goEntry,
  goExample,
  productionCommands,
  unitEntry,
} from "./test-launch-pass-as-fixtures.ts"

/**
 * The test's deadline (correction F1): the harness's own, plus the two
 * real `tl-test` runs, each bounded by `runBoundMillis`, that run
 * synchronously while the client runs.
 */
const launchMillis = repositoryHarnessMillis + 2 * runBoundMillis

/** A launch file's commands as written, every key kept. */
const WrittenLaunch = Schema.fromJsonString(
  Schema.Struct({
    testCommands: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
  }),
)

/** Every command a launch file holds, as written on disk. */
const commandsAt = (path: string) =>
  Effect.map(
    Schema.decodeUnknownEffect(WrittenLaunch)(readFileSync(path, "utf8")),
    (launch) => launch.testCommands,
  )

/** The keys of a launch file's command since dogfood-36. */
const launchKeys = [
  "name",
  "command",
  "files",
  "env",
  "timeLimitSeconds",
  "maxFiles",
  "passAs",
]

/**
 * While the client runs: writes the test files into the worktree and runs
 * the real `tl-test` on the written launch file for each command, keeping
 * the lines each printed.
 */
const runBothWhileRunning =
  (state: string, printed: Array<ReadonlyArray<string>>) =>
  (launch: ClientLaunch) => {
    writeUnder(launch.cwd, "app/a/a_test.sh", "")
    writeUnder(launch.cwd, "app/a/b_test.sh", "")
    writeUnder(launch.cwd, "t/x.sh", "")
    const run = (args: ReadonlyArray<string>) =>
      runBounded(
        [tlTestScript, `${state}/tl-test.json`, ...args],
        { cwd: state, env: baseEnv },
        runBoundMillis,
      ).lines
    printed.push(run(["go", "app/a/a_test.sh", "app/a/b_test.sh"]))
    printed.push(run(["unit", "t/x.sh"]))
  }

const formsReachLaunch = (harness: Harness) =>
  Effect.gen(function* () {
    const commands = yield* productionCommands(harness, [goEntry, unitEntry])
    expect(commands.map((command) => command.passAs)).toEqual([
      TestArgumentForms.Package,
      TestArgumentForms.Files,
    ])
    yield* opened(harness)
    const context = testContext(harness, { commands })
    const state = realStateDir(harness)
    const printed: Array<ReadonlyArray<string>> = []
    harness.client.enqueue({
      ...claudeSuccess,
      alongside: runBothWhileRunning(state, printed),
    })
    yield* implement(context, { waive: false })
    const intent = yield* firstIntent(harness)
    const sessionId = yield* sessionIdOf(harness)
    const kept = keptLaunchPath(state, sessionId, intent.opId)
    const fixed = `${state}/tl-test.json`
    for (const path of [kept, fixed]) {
      const written = yield* commandsAt(path)
      expect(written.map((command) => Object.keys(command))).toEqual([
        launchKeys,
        launchKeys,
      ])
      expect(written.map((command) => command.passAs)).toEqual([
        TestArgumentForms.Package,
        TestArgumentForms.Files,
      ])
    }
    const [go, unit] = printed
    expect(go?.[0]).toBe("| ./app/a")
    expect(go?.at(-1)).toMatch(/^tl-test go: PASSED in \d+\.\ds$/)
    expect(unit?.[0]).toBe("| t/x.sh")
    expect(unit?.at(-1)).toMatch(/^tl-test unit: PASSED in \d+\.\ds$/)
    const lines = (harness.client.launches[0]?.argv[2] ?? "").split("\n")
    const launcher = `${state}/tl-test.sh`
    expect(lines).toContain(
      "- `go`: files matching `app/**/*_test.sh`; time limit 60 s; at most " +
        "2 files per run (maxFiles 2). " +
        `Call: \`${launcher} go <file>...\`; ` +
        `e.g. \`${launcher} go ${goExample}\`. ` +
        "tl-test runs the package of each named file: the runner gets the " +
        "file's directory as ./<dir>, once per directory.",
    )
    expect(lines).toContain(
      "- `unit`: files matching `t/*.sh`; time limit 60 s; at most 1 files " +
        `per run (maxFiles 1). Call: \`${launcher} unit <file>...\``,
    )
  })

describe("a test command's passAs, from the configuration", () => {
  it.effect(
    "reaches both launch files, the runner's argv and the brief (owner's " +
      "check)",
    () => withHarness({}, formsReachLaunch),
    launchMillis,
  )
})
