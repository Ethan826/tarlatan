// The files a launch with test commands writes after admission: the launch
// file and its kept copy, the launcher, and the profile naming the directory.
import { Array as Arr, Effect } from "effect"
import type { OpId } from "../domain/ids.ts"
import {
  type ConfiguredTestCommand,
  TestLaunchFilesFailed,
} from "../domain/test-commands.ts"
import type { TestCommandSpec } from "../domain/test-runs.ts"
import { claudeTestSettings } from "../format/claude-test-settings.ts"
import { testLauncherText, testLaunchText } from "../format/test-launcher.ts"
import { writeLauncherWith } from "../runtime/test-launch-files.ts"
import { claudeSettingsPath } from "./claude-profile.ts"
import { utf8Bytes } from "./client-output.ts"
import { productionFlush } from "./production-flush.ts"
import type { SessionContext } from "./session-context.ts"
import {
  type CheckedTestLaunch,
  keptLaunchPath,
  profilePlanOf,
  testLauncherPath,
  testLaunchFilePath,
} from "./test-launch.ts"

/** The launch's names for its files: session, operation and directory. */
export interface LaunchNames {
  readonly sessionId: string
  readonly opId: OpId
  readonly tmpDir: string
}

/**
 * The fixed launch file and its kept copy, both naming the temporary
 * directory, then the launcher (ruling 3; design "Configuration and the
 * binding").
 */
export const launchFilesWritten = (
  context: SessionContext,
  checked: CheckedTestLaunch,
  names: LaunchNames,
) =>
  Effect.gen(function* () {
    const launchFile = testLaunchFilePath(checked.stateDir)
    const bytes = yield* utf8Bytes(
      testLaunchText({
        worktree: checked.identity.path,
        tmpDir: names.tmpDir,
        testCommands: Arr.map(checked.testCommands, specOf),
      }),
    )
    yield* publishedLaunch(context, launchFile, bytes)
    yield* publishedLaunch(
      context,
      keptLaunchPath(checked.stateDir, names.sessionId, names.opId),
      bytes,
    )
    yield* writeLauncherWith(productionFlush)(
      testLauncherPath(checked.stateDir),
      testLauncherText({
        node: checked.node,
        script: checked.script,
        launchFile,
      }),
    )
  })

/** The profile with test commands, naming the temporary directory. */
export const profilePublished = (
  context: SessionContext,
  checked: CheckedTestLaunch,
  tmpDir: string,
) =>
  Effect.gen(function* () {
    const settings = yield* Effect.fromResult(
      claudeTestSettings(checked.identity, context.settings.checkCommands, {
        ...profilePlanOf(checked),
        tmpDir,
      }),
    )
    yield* context.capabilities.stateFiles.publish(
      claudeSettingsPath(context.settings.stateDir),
      yield* utf8Bytes(settings),
    )
  })

/** Publishes a launch file at `path`; a failure is `TestLaunchFilesFailed`. */
const publishedLaunch = (
  context: SessionContext,
  path: string,
  bytes: Uint8Array,
) =>
  Effect.mapError(
    context.capabilities.stateFiles.publish(path, bytes),
    (failed) => new TestLaunchFilesFailed({ path, reason: failed.reason }),
  )

/**
 * A configured command as the launch file holds it: Domain's spec, without
 * `writablePaths` or `example`, and always with `passAs`, the files form
 * too, so `tl-test` reads the form from the launch, never the
 * configuration (dogfood-36 ruling 2).
 */
const specOf = (command: ConfiguredTestCommand): TestCommandSpec => ({
  name: command.name,
  command: command.command,
  files: command.files,
  env: command.env,
  timeLimitSeconds: command.timeLimitSeconds,
  maxFiles: command.maxFiles,
  passAs: command.passAs,
})
