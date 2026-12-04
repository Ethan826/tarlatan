// The file-system checks of a launch with test commands, in their order:
// the worktree and the programs, the writable paths, the real roots, and the
// refusal of any path where the agent may write.
import { Array as Arr, Effect, Record } from "effect"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { launchPathRefusal } from "../features/test-launch.ts"
import { checkWritablePaths } from "../features/test-launch-writable.ts"
import { diskIdentity } from "../runtime/launch-entry-identity.ts"
import { realPathOfFileOrDirectory } from "../runtime/launch-path-resolution.ts"
import type { SessionContext } from "./session-context.ts"
import { foundNode, preflight } from "./test-programs.ts"
import { failWhenSome, homeUnset, realOf } from "./test-real-paths.ts"
import { preparedScratchRoot } from "./test-scratch.ts"

/** The real paths and the writable paths a refusal is decided over. */
export interface CheckedRoots {
  readonly node: string
  readonly script: string
  readonly tarlatanRoot: string
  readonly stateDir: string
  readonly scratchRoot: string
  readonly worktree: string
  readonly writablePaths: ReadonlyArray<string>
}

/** `tl-test`'s script under tarlatan's root (dogfood-10, plan Task 1.4). */
const testScriptPath = "src/facade/tl-test.ts"

/**
 * The worktree's real path and the client environment's `PATH`, after each
 * command's program passed preflight (design "Preflight"; ruling 7).
 */
export const programsFound = (
  context: SessionContext,
  identity: RecordedGitIdentity,
) =>
  Effect.gen(function* () {
    const worktree = yield* realOf("the worktree", identity.path)
    const searchPath = Record.get(
      context.capabilities.parentEnvironment,
      "PATH",
    )
    yield* Effect.forEach(
      context.settings.testCommands,
      preflight(searchPath, identity.path),
      { discard: true },
    )
    return { worktree, searchPath }
  })

/**
 * The commands' `writablePaths` checked against the cache roots under the
 * home directory (ruling 2); `HOME` unset is refused.
 */
export const writablePathsChecked = (context: SessionContext) =>
  Effect.gen(function* () {
    const { settings } = context
    const home = yield* Effect.fromOption(settings.testRoots.home, () =>
      homeUnset("the home directory"),
    )
    const configured = Arr.flatMap(
      settings.testCommands,
      (command) => command.writablePaths,
    )
    return yield* Effect.flatMap(
      Effect.sync(() =>
        checkWritablePaths(
          configured,
          home,
          realPathOfFileOrDirectory,
          diskIdentity,
        ),
      ),
      Effect.fromResult,
    )
  })

/**
 * The real paths a launch binds: Node's, `tl-test`'s script, tarlatan's
 * root, the state directory, and the scratch directory, made when absent.
 */
export const realRoots = (
  context: SessionContext,
  searchPath: Parameters<typeof foundNode>[0],
) =>
  Effect.gen(function* () {
    const { settings } = context
    const node = yield* foundNode(
      searchPath,
      yield* settings.testRoots.workingDirectory,
    )
    const script = yield* realOf(
      "tl-test's script",
      `${settings.testRoots.tarlatanRoot}/${testScriptPath}`,
    )
    const tarlatanRoot = yield* realOf(
      "tarlatan's root",
      settings.testRoots.tarlatanRoot,
    )
    const stateDir = yield* realOf("the state directory", settings.stateDir)
    const scratchRoot = yield* preparedScratchRoot(
      settings.testRoots.scratchRoot,
    )
    return { node, script, tarlatanRoot, stateDir, scratchRoot }
  })

/**
 * The refusal of any of the real paths that lies where the agent may write,
 * or of a worktree or grant a denial would cover, each decided by text and
 * by the device and inode of the path and its parents (owner's ruling R2,
 * correction 4, finding F1).
 */
export const pathsChecked = (context: SessionContext, roots: CheckedRoots) =>
  Effect.gen(function* () {
    const clientArea = yield* context.settings.testRoots.clientArea
    const paths = {
      protectedPaths: {
        Node: roots.node,
        "tl-test's script": roots.script,
        "tarlatan's root": roots.tarlatanRoot,
        "the state directory": roots.stateDir,
      },
      tarlatanRoot: roots.tarlatanRoot,
      scratchRoot: roots.scratchRoot,
      worktree: roots.worktree,
      stateDir: roots.stateDir,
      writablePaths: roots.writablePaths,
      clientArea,
      identityOf: diskIdentity,
    }
    yield* failWhenSome(launchPathRefusal(paths))
  })
