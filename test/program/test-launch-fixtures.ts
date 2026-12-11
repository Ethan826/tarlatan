// Shared fixtures of the launch tests with test commands (dogfood-11):
// the session harness's context with test commands configured, roots of
// its own under the harness's directory (ruling 3: every root is
// injected), a PATH holding a stand-in `node`, and a version read that a
// test chooses, so no real Node is needed. The state directory is the
// harness's `<dir>/state`, not the harness's own, which holds the worktree
// (see `testStateDir`). Everything sits under the
// harness's directory, outside `/private/tmp/claude-` only when the
// system's temporary directory is, so the launches that pass every check
// run in the owner's check, not inside the agent's sandbox.
import { Effect, Option } from "effect"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { userInfo } from "node:os"
import { clientAreaOf } from "../../src/features/test-launch-paths.ts"
import type { ConfiguredTestCommand } from "../../src/domain/test-commands.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import type { ReadProgramVersion } from "../../src/runtime/client-version.ts"
import { stateFiles } from "../../src/runtime/state-files.ts"
import { publishClaudeProfileWith } from "../../src/program/claude-profile.ts"
import {
  codexHomePaths,
  preparedCodexHome,
} from "../../src/program/codex-home.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryRoot } from "./session-harness-constants.ts"

/** One test command: plain `/bin/sh` on one `t/*.sh` file, nothing writable. */
export const shCommand = (
  overrides: Partial<ConfiguredTestCommand> = {},
): ConfiguredTestCommand => ({
  name: "unit",
  command: ["/bin/sh"],
  files: ["t/*.sh"],
  env: {},
  timeLimitSeconds: 60,
  maxFiles: 1,
  passAs: TestArgumentForms.Files,
  writablePaths: [],
  ...overrides,
})

/** A version read that answers `stdout` and exit 0, and starts nothing. */
export const versionAnswering =
  (stdout: string): ReadProgramVersion =>
  () =>
    Effect.succeed({ exitCode: 0, stdout, stderr: "" })

/**
 * A version read that dies if called: a test that passes with it shows no
 * process was started.
 */
export const neverCalled: ReadProgramVersion = () =>
  Effect.die("the version read was called")

/** Makes `path` a directory unless something is there. */
export const directory = (path: string) => {
  if (!existsSync(path)) mkdirSync(path)
  return path
}

/** Writes an executable `/bin/sh` script at `path`. */
export const executable = (path: string, body = "exit 0\n") => {
  writeFileSync(path, `#!/bin/sh\n${body}`)
  chmodSync(path, 0o755)
  return path
}

/**
 * The paths a test-commands context uses, all under the harness's directory.
 */
export interface TestLayout {
  readonly home: string
  readonly scratchRoot: string
  /** The directory on PATH holding the stand-in `node`. */
  readonly bin: string
  readonly worktree: string
}

/** Options of {@link withTestCommands}. */
export interface TestOptions {
  readonly commands?: ReadonlyArray<ConfiguredTestCommand>
  readonly version?: ReadProgramVersion
  /**
   * PATH of tarlatan's environment; the stand-in `node`'s directory first by
   * default.
   */
  readonly path?: (layout: TestLayout) => string
  readonly tarlatanRoot?: string
  /** Extra variables of tarlatan's environment. */
  readonly environment?: Readonly<Record<string, string>>
  /** The state directory; {@link testStateDir} by default. */
  readonly stateDir?: string
  /**
   * Tarlatan's working directory, from which a relative PATH entry is resolved
   * for Node; the harness's directory by default.
   */
  readonly workingDirectory?: string
}

/**
 * The layout under `harness.dir`, made on disk: home, its cache, a `bin` with
 * `node`, the worktree's directory.
 */
export const testLayout = (harness: Harness): TestLayout => {
  const home = directory(`${harness.dir}/home`)
  directory(`${home}/.cache`)
  directory(`${home}/.cache/bun`)
  const bin = directory(`${harness.dir}/bin`)
  executable(`${bin}/node`)
  return {
    home,
    scratchRoot: `${home}/.tarlatan/scratch`,
    bin,
    worktree: directory(harness.worktree.path),
  }
}

/**
 * The state directory a test-commands context uses: `<dir>/state`, made
 * with the reviewer's Codex home and a stand-in login. The harness's own
 * state directory holds its worktree, which the profile's second guard
 * refuses (ruling 5), so a launch with test commands needs another.
 */
export const testStateDir = (harness: Harness): string => {
  const state = `${harness.dir}/state`
  if (!existsSync(state)) {
    mkdirSync(state)
    plantedCodexLogin(state)
  }
  return state
}

/**
 * The harness's context with test commands, the layout's roots and its own
 * state directory.
 */
export const testContext = (
  harness: Harness,
  options: TestOptions = {},
): SessionContext => {
  const layout = testLayout(harness)
  const path =
    options.path === undefined
      ? `${layout.bin}:/usr/bin:/bin`
      : options.path(layout)
  const stateDir = options.stateDir ?? testStateDir(harness)
  return {
    capabilities: {
      ...harness.context.capabilities,
      parentEnvironment: {
        PATH: path,
        HOME: layout.home,
        ...options.environment,
      },
      readNodeVersion: options.version ?? versionAnswering("v26.6.0\n"),
      publishClaudeProfile: publishClaudeProfileWith(stateFiles, stateDir),
      prepareCodexHome: preparedCodexHome(codexHomePaths(stateDir)),
    },
    settings: {
      ...harness.context.settings,
      stateDir,
      testCommands: options.commands ?? [shCommand()],
      testRoots: {
        home: Option.some(layout.home),
        scratchRoot: Option.some(layout.scratchRoot),
        tarlatanRoot: options.tarlatanRoot ?? repositoryRoot,
        workingDirectory: Effect.succeed(
          options.workingDirectory ?? harness.dir,
        ),
        clientArea: Effect.succeed(clientAreaOf(userInfo().uid)),
      },
    },
  }
}

/** The harness with its context replaced by {@link testContext}. */
export const withTestCommands = (
  harness: Harness,
  options: TestOptions = {},
): Harness => ({
  ...harness,
  context: testContext(harness, options),
})

/**
 * The real path of the test-commands state directory, where the launcher and
 * the launch file go.
 */
export const realStateDir = (harness: Harness) =>
  realpathSync(testStateDir(harness))
