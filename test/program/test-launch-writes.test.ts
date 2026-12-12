// A launch with test commands that passes every check (dogfood-11 rulings
// 3, 5, 6, 8 and 10). Every path must lie outside `/private/tmp/claude-`,
// so inside the agent's sandbox these tests are refused before admission;
// the owner's check runs them. The client is the fake; Node is a stand-in
// whose version the test answers.

// A launch with test commands that passes every check (dogfood-11 rulings
// 3, 5, 6, 8 and 10): it writes the launcher, both launch files and the
// profile after admission and removes the temporary directory after. Every
// path must lie outside `/private/tmp/claude-`,
// so inside the agent's sandbox these tests are refused before admission;
// the owner's check runs them. The client is the fake; Node is a stand-in
// whose version the test answers.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from "node:fs"
import { claudeModel } from "../../src/domain/profiles.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { claudeTestSettings } from "../../src/format/claude-test-settings.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { keptLaunchPath } from "../../src/program/test-launch.ts"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryRoot } from "./session-harness-constants.ts"
import { firstIntent, opened } from "./session-steps.ts"
import { realStateDir, testContext } from "./test-launch-fixtures.ts"
import { DecodedLaunch, launchAt } from "./test-launch-run-fixtures.ts"

/**
 * What a launch saw while the client ran: the temporary directory, its mode,
 * and the profile.
 */
interface Seen {
  readonly tmpDir: string
  readonly mode: number
  readonly settings: string
}

/**
 * The temporary directory the fixed launch file names, read while the client
 * runs.
 */
const tmpDirNamed = (launchFile: string): string =>
  Result.getOrElse(
    Result.map(
      Schema.decodeUnknownResult(DecodedLaunch)(
        readFileSync(launchFile, "utf8"),
      ),
      (decoded) => decoded.tmpDir,
    ),
    () => "",
  )

/**
 * Records in `seen`, while the client runs, the temporary directory, its mode
 * and the profile.
 */
const recordWhileRunning = (state: string, seen: Array<Seen>) => () => {
  const tmpDir = tmpDirNamed(`${state}/tl-test.json`)
  seen.push({
    tmpDir,
    mode: lstatSync(tmpDir).mode & 0o777,
    settings: readFileSync(`${state}/claude-settings.json`, "utf8"),
  })
}

/**
 * The profile expected for the launch of `harness` whose temporary directory is
 * `tmpDir`.
 */
const expectedSettings = (
  harness: Harness,
  context: SessionContext,
  state: string,
  tmpDir: string,
) =>
  claudeTestSettings(
    {
      path: harness.worktree.path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    },
    [],
    {
      testCommands: context.settings.testCommands,
      launcher: `${state}/tl-test.sh`,
      launchFile: `${state}/tl-test.json`,
      stateDir: state,
      tarlatanRoot: repositoryRoot,
      tmpDir,
      writablePaths: [],
      identityOf: diskIdentity,
    },
  )

const launchesWithTests = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const seen: Array<Seen> = []
    const context = testContext(harness, {
      environment: { BASH_MAX_TIMEOUT_MS: "5000" },
    })
    const state = realStateDir(harness)
    harness.client.enqueue({
      ...claudeSuccess,
      alongside: recordWhileRunning(state, seen),
    })
    yield* implement(context, { waive: false })
    const intent = yield* firstIntent(harness)
    const sessionId = yield* sessionIdOf(harness)
    const kept = yield* launchAt(keptLaunchPath(state, sessionId, intent.opId))
    const [during] = seen
    const scratch = realpathSync(`${harness.dir}/home/.tarlatan/scratch`)
    expect(kept.tmpDir).toBe(during?.tmpDir)
    expect(
      kept.tmpDir.startsWith(`${scratch}/${sessionId}.${intent.opId}.`),
    ).toBe(true)
    expect(kept.testCommands).toEqual([
      {
        name: "unit",
        command: ["/bin/sh"],
        files: ["t/*.sh"],
        env: {},
        timeLimitSeconds: 60,
        maxFiles: 1,
        passAs: TestArgumentForms.Files,
      },
    ])
    expect(yield* launchAt(`${state}/tl-test.json`)).toEqual(kept)
    expect(during?.mode).toBe(0o700)
    expect(kept.tmpDir.startsWith(`${state}/`)).toBe(false)
    expect(
      kept.tmpDir.startsWith(`${realpathSync(harness.dir)}/worktree`),
    ).toBe(false)
    expect(lstatSync(`${state}/tl-test.sh`).mode & 0o777).toBe(0o500)
    const script = realpathSync(`${repositoryRoot}/src/facade/tl-test.ts`)
    expect(readFileSync(`${state}/tl-test.sh`, "utf8")).toContain(
      `'${script}' '${state}/tl-test.json' "$@"`,
    )
    expect(Result.succeed(during?.settings)).toEqual(
      expectedSettings(harness, context, state, kept.tmpDir),
    )
    const [launch] = harness.client.launches
    expect(launch?.env.BASH_DEFAULT_TIMEOUT_MS).toBe("600000")
    expect(Object.keys(launch?.env ?? {})).not.toContain("BASH_MAX_TIMEOUT_MS")
    expect(launch?.argv.slice(5, 8)).toEqual([
      "--verbose",
      "--model",
      claudeModel,
    ])
    expect(launch?.argv[2]).toContain(
      `Call: \`${state}/tl-test.sh unit <file>...\``,
    )
    expect(existsSync(kept.tmpDir)).toBe(false)
    expect(readdirSync(`${scratch}/removed`)).toEqual([])
    expect(harness.warned).toEqual([])
  })

describe("implement with test commands (owner's check)", () => {
  it.effect(
    "writes the launcher, both launch files and the profile after " +
      "admission, and removes the temporary directory after",
    () => withHarness({}, launchesWithTests),
  )
})
