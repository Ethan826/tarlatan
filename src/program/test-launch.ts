// A launch with test commands, before admission (design
// 2026-11-30-agent-run-tests-design.md, "Configuration", "The profile",
// "Preflight"; dogfood-11 rulings 2, 3, 4 and 7). `implement` and
// `correct` call `preparedEditingLaunch` in their prepare step. Without
// test commands it publishes v0.2.1's profile, exactly as before, and
// nothing new is created or looked up. With them every check that can
// refuse runs here, before admission, in this order: the worktree's real
// path; preflight of each command's program, which starts no process; the
// `writablePaths` against the cache roots; Node's real path on the client
// environment's `PATH`, a relative entry resolved from tarlatan's working
// directory; the real paths of `tl-test`'s script, tarlatan's root and
// the state directory; the scratch directory, made 0700 at both levels
// when absent and refused when a link or another user's, whichever
// process made it (correction 3, finding F2); the
// refusal of any of those paths that lies where the agent may write, or of
// a worktree or grant a denial would cover, each decided by text and by
// the device and inode lstat reads of the path and its parents (owner's
// ruling R2, correction 4, finding F1); the profile's own checks on
// everything but the temporary directory (review finding F3); and last
// `<node> --version`, the one process started, only once Node's path has
// passed (review finding F1). What must follow admission is in
// test-launch-admitted.ts.
import { Effect } from "effect"
import {
  type ConfiguredTestCommand,
  NodeUnusable,
  TestLaunchPathRefused,
  TestProgramMissing,
  type WritablePathRefused,
} from "../domain/test-commands.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import {
  type TestCommandRefused,
  type TestProfilePlan,
  testProfileRefusal,
} from "../format/claude-test-settings.ts"
import type { TestBrief } from "../format/test-brief.ts"
import { diskIdentity } from "../runtime/test-launch-files.ts"
import type { SessionContext } from "./session-context.ts"
import { failWhenSome } from "./test-real-paths.ts"
export { removedDirectoryName, preparedLevelWith } from "./test-scratch.ts"
export type { ScratchLevelFiles } from "./test-scratch.ts"
import { nodeVersionChecked } from "./test-programs.ts"
import {
  pathsChecked,
  programsFound,
  realRoots,
  writablePathsChecked,
} from "./test-launch-checks.ts"

/**
 * Every refusal of a launch with test commands before admission; each
 * expires armed waivers. The profile's own refusals are among them, since
 * its checks run here too (review finding F3).
 */
export type TestLaunchRefusal =
  | TestProgramMissing
  | WritablePathRefused
  | NodeUnusable
  | TestLaunchPathRefused
  | TestCommandRefused
  | ProfilePathUnsafe
  | CheckCommandRefused

/**
 * A launch whose checks passed: what the post-admission step and the brief
 * need, every path real.
 */
export interface CheckedTestLaunch {
  readonly identity: RecordedGitIdentity
  readonly testCommands: ReadonlyArray<ConfiguredTestCommand>
  readonly node: string
  readonly script: string
  readonly tarlatanRoot: string
  readonly stateDir: string
  readonly scratchRoot: string
  readonly writablePaths: ReadonlyArray<string>
}

/**
 * The launcher's path: fixed per state directory, rewritten by each launch
 * under the lock (ruling 3).
 */
export const testLauncherPath = (stateDir: string): string =>
  `${stateDir}/tl-test.sh`

/**
 * The launch file's path: fixed per state directory, rewritten by each launch
 * under the lock (ruling 3).
 */
export const testLaunchFilePath = (stateDir: string): string =>
  `${stateDir}/tl-test.json`

/**
 * The copy of the launch file kept with the step's records,
 * `<stateDir>/<sessionId>.<opId>.tl-test.json` (ruling 3; design
 * "Configuration and the binding"): what the agent of that attempt could
 * run. The review brief's test sentence follows it (ruling 10).
 */
export const keptLaunchPath = (
  stateDir: string,
  sessionId: string,
  opId: string,
): string => `${stateDir}/${sessionId}.${opId}.tl-test.json`

/** What the brief says of the checked launch's commands. */
export const testBriefOf = (checked: CheckedTestLaunch): TestBrief => ({
  launcher: testLauncherPath(checked.stateDir),
  commands: checked.testCommands,
})

/**
 * The checks of a launch with test commands before admission (see the
 * module comment), returning what the post-admission step needs. Fails
 * with a {@link TestLaunchRefusal}; starts no process but `<node>
 * --version`, and that last.
 */
export const checkedTestLaunch = (
  context: SessionContext,
  session: OpenSession,
) =>
  Effect.gen(function* () {
    const identity = session.opened.worktree
    const found = yield* programsFound(context, identity)
    const writablePaths = yield* writablePathsChecked(context)
    const roots = yield* realRoots(context, found.searchPath)
    const { worktree } = found
    yield* pathsChecked(context, { ...roots, worktree, writablePaths })
    const checked = {
      identity,
      testCommands: context.settings.testCommands,
      ...roots,
      writablePaths,
    } satisfies CheckedTestLaunch
    yield* profileChecked(context, checked)
    yield* nodeVersionChecked(context, checked.node)
    return checked
  })

/**
 * The profile's own refusals on everything but the temporary directory
 * (review finding F3), decided before admission.
 */
const profileChecked = (context: SessionContext, checked: CheckedTestLaunch) =>
  failWhenSome(
    testProfileRefusal(
      checked.identity,
      context.settings.checkCommands,
      profilePlanOf(checked),
    ),
  )

/**
 * What the profile binds before admission, for its checks there (ruling
 * 3; review finding F3): the paths and commands {@link CheckedTestLaunch}
 * holds, without the temporary directory, which is made after.
 */
export const profilePlanOf = (checked: CheckedTestLaunch): TestProfilePlan => ({
  testCommands: checked.testCommands,
  launcher: testLauncherPath(checked.stateDir),
  launchFile: testLaunchFilePath(checked.stateDir),
  stateDir: checked.stateDir,
  tarlatanRoot: checked.tarlatanRoot,
  writablePaths: checked.writablePaths,
  identityOf: diskIdentity,
})
