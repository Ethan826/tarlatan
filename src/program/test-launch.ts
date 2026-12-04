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
import { Array as Arr, Effect, Match, Option, Record, Schema } from "effect"
import {
  type ConfiguredTestCommand,
  NodeUnusable,
  TestLaunchPathRefused,
  TestProgramMissing,
  type WritablePathRefused,
} from "../domain/test-commands.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  type StoreDirectoryParentMissing,
  type StoreDirectoryRefused,
  UseStoreDirectory,
} from "../domain/store-directory.ts"
import {
  judgeCreatedStoreDirectory,
  judgeStoreDirectory,
  parentOf,
} from "../features/store-directory.ts"
import {
  checkWritablePaths,
  launchPathRefusal,
  nodeCandidates,
  nodeVersionVerdict,
  programCandidates,
} from "../features/test-launch.ts"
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
import {
  createStoreDirectory,
  readStoreDirectory,
} from "../runtime/store-directory.ts"
import {
  diskIdentity,
  isExecutableFile,
  ownedByUser,
  realPathIfAny,
  realPathOfFileOrDirectory,
} from "../runtime/test-launch-files.ts"
import type { SessionContext } from "./session-context.ts"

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

/** A launch whose checks passed: what the post-admission step and the brief need, every path real. */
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

/** `tl-test`'s script under tarlatan's root (dogfood-10, plan Task 1.4). */
const testScriptPath = "src/facade/tl-test.ts"

/** The directory under the scratch directory that removal renames into (ruling 8). */
export const removedDirectoryName = "removed"

/** The role the scratch directory's refusals name. */
const scratchRole = "the scratch directory"

/** The launcher's path: fixed per state directory, rewritten by each launch under the lock (ruling 3). */
export const testLauncherPath = (stateDir: string): string =>
  `${stateDir}/tl-test.sh`

/** The launch file's path: fixed per state directory, rewritten by each launch under the lock (ruling 3). */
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
    const { settings, capabilities } = context
    const identity = session.opened.worktree
    const worktree = yield* realOf("the worktree", identity.path)
    const searchPath = Record.get(capabilities.parentEnvironment, "PATH")
    yield* Effect.forEach(
      settings.testCommands,
      preflight(searchPath, identity.path),
      { discard: true },
    )
    const home = yield* Effect.fromOption(settings.testRoots.home, () =>
      homeUnset("the home directory"),
    )
    const configured = Arr.flatMap(
      settings.testCommands,
      (command) => command.writablePaths,
    )
    const writablePaths = yield* Effect.flatMap(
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
    const protectedPaths = {
      Node: node,
      "tl-test's script": script,
      "tarlatan's root": tarlatanRoot,
      "the state directory": stateDir,
    }
    const clientArea = yield* settings.testRoots.clientArea
    const paths = {
      protectedPaths,
      tarlatanRoot,
      scratchRoot,
      worktree,
      stateDir,
      writablePaths,
      clientArea,
      identityOf: diskIdentity,
    }
    yield* failWhenSome(yield* Effect.sync(() => launchPathRefusal(paths)))
    const checked = {
      identity,
      testCommands: settings.testCommands,
      node,
      script,
      tarlatanRoot,
      stateDir,
      scratchRoot,
      writablePaths,
    } satisfies CheckedTestLaunch
    yield* failWhenSome(
      yield* Effect.sync(() =>
        testProfileRefusal(
          identity,
          settings.checkCommands,
          profilePlanOf(checked),
        ),
      ),
    )
    yield* nodeVersionChecked(context, node)
    return checked
  })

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

/** Fails with the refusal an option holds, if it holds one. */
const failWhenSome = <E>(refusal: Option.Option<E>): Effect.Effect<void, E> =>
  Option.match(refusal, { onNone: () => Effect.void, onSome: Effect.fail })

/**
 * Preflight of one command (design "Preflight"; ruling 7): its program,
 * an absolute path, a name on the client's `PATH` or a path relative to
 * the worktree, must be an executable regular file, else
 * {@link TestProgramMissing}. Nothing is started.
 */
const preflight =
  (searchPath: Option.Option<string>, worktree: string) =>
  (command: ConfiguredTestCommand) =>
    Effect.flatMap(
      Effect.findFirst(
        programCandidates(
          Arr.headNonEmpty(command.command),
          searchPath,
          worktree,
        ),
        isExecutableFile,
      ),
      Option.match({
        onNone: () =>
          Effect.fail(
            new TestProgramMissing({
              command: command.name,
              program: Arr.headNonEmpty(command.command),
            }),
          ),
        onSome: () => Effect.void,
      }),
    )

/**
 * Node for `tl-test` (ruling 4): the real path of the first executable
 * `node` on the client environment's `PATH`, a relative or empty entry
 * resolved from tarlatan's working directory `workingDirectory`
 * (correction 3, finding F3), else {@link NodeUnusable}. Nothing is run:
 * its version is read only after its real path passed every check, so a
 * Node found in the worktree is refused first (review finding F1).
 */
const foundNode = (
  searchPath: Option.Option<string>,
  workingDirectory: string,
) =>
  Effect.gen(function* () {
    const found = yield* Effect.findFirst(
      nodeCandidates(searchPath, workingDirectory),
      isExecutableFile,
    )
    const path = yield* Effect.fromOption(
      found,
      () =>
        new NodeUnusable({
          reason: "no node is on the client environment's PATH",
        }),
    )
    return yield* realOf("Node", path)
  })

/**
 * Requires that `<node> --version`, read with every `NODE_*` and `BUN_*`
 * variable cleared, reports 26 or later (ruling 4), else
 * {@link NodeUnusable}. It runs `node` outside the sandbox, so it is the
 * last check, after Node's real path has been refused anywhere the agent
 * may write (review finding F1).
 */
const nodeVersionChecked = (context: SessionContext, node: string) =>
  Effect.gen(function* () {
    const version = yield* Effect.mapError(
      context.capabilities.readNodeVersion(node),
      (failed) =>
        new NodeUnusable({
          reason: `${node} --version did not run: ${failed.reason}`,
        }),
    )
    yield* Effect.fromResult(
      nodeVersionVerdict(node, version.exitCode, version.stdout),
    )
  })

/**
 * The scratch directory's real path, after each of its parent, itself
 * and its `removed` directory is judged as a store directory is judged,
 * without following a link at the path, and made 0700 when absent; a
 * link, anything but a directory, or a directory of another user is
 * refused (ruling 3; review M1).
 */
const preparedScratchRoot = (scratchRoot: Option.Option<string>) =>
  Effect.gen(function* () {
    const root = yield* Effect.fromOption(scratchRoot, () =>
      homeUnset(scratchRole),
    )
    yield* Effect.forEach(
      [parentOf(root), root, `${root}/${removedDirectoryName}`],
      preparedLevel,
      { discard: true },
    )
    return yield* realOf(scratchRole, root)
  })

/**
 * The file system one scratch level is prepared with: the store
 * directory's reading and creation, and whether an entry is the user's
 * own. Tests substitute one to lose the `mkdir` race to another user.
 */
export interface ScratchLevelFiles {
  /** What is at a level, read without following a link. */
  readonly read: typeof readStoreDirectory
  /** Makes a level, mode 0700; fails when `mkdir` or `chmod` fails. */
  readonly create: typeof createStoreDirectory
  /** Whether the entry at a level is the user's own. */
  readonly owned: typeof ownedByUser
}

/** The disk's scratch-level calls. */
const diskScratchLevel: ScratchLevelFiles = {
  read: readStoreDirectory,
  create: createStoreDirectory,
  owned: ownedByUser,
}

/**
 * One level of the scratch directory over `files`: used when it is the
 * user's own directory, made when absent. Its owner is checked after
 * either branch: when `mkdir` loses a race, the directory another process
 * made in between passes the store-directory judgment, and is refused
 * here when another user owns it (ruling 3; correction 3, finding F2).
 */
export const preparedLevelWith = (files: ScratchLevelFiles) => (path: string) =>
  Effect.gen(function* () {
    const action = yield* Effect.mapError(
      Effect.fromResult(judgeStoreDirectory(path, yield* files.read(path))),
      (refused) => scratchRefused(path, refusalReason(refused)),
    )
    if (!Schema.is(UseStoreDirectory)(action)) yield* createdLevel(files, path)
    yield* requireOwned(files, path)
  })

/** One level of the scratch directory made, then read again and judged. */
const createdLevel = (files: ScratchLevelFiles, path: string) =>
  Effect.gen(function* () {
    const created = yield* Effect.result(files.create(path))
    yield* Effect.mapError(
      Effect.fromResult(
        judgeCreatedStoreDirectory(path, created, yield* files.read(path)),
      ),
      (refused) => scratchRefused(path, refusalReason(refused)),
    )
  })

/** One level of the scratch directory on disk. */
const preparedLevel = preparedLevelWith(diskScratchLevel)

/** Refuses a scratch level another user owns. */
const requireOwned = (files: ScratchLevelFiles, path: string) =>
  Effect.flatMap(files.owned(path), (owned) =>
    owned
      ? Effect.void
      : Effect.fail(scratchRefused(path, "belongs to another user")),
  )

/** The reason a store-directory judgment gives. */
const refusalReason = (
  refused: StoreDirectoryParentMissing | StoreDirectoryRefused,
): string =>
  Match.valueTags(refused, {
    StoreDirectoryRefused: (judged) => judged.reason,
    StoreDirectoryParentMissing: (missing) =>
      `its parent ${missing.parent} is missing`,
  })

/** The refusal of the scratch level `path` for `reason`. */
const scratchRefused = (path: string, reason: string) =>
  new TestLaunchPathRefused({ role: scratchRole, path, reason })

/** The refusal of a launch with test commands while `HOME` is unset. */
const homeUnset = (role: string) =>
  new TestLaunchPathRefused({ role, path: "", reason: "HOME is unset" })

/** The real path of `path` in the role `role`, or its refusal. */
const realOf = (role: string, path: string) =>
  Effect.flatMap(realPathIfAny(path), (real) =>
    Effect.fromOption(
      real,
      () =>
        new TestLaunchPathRefused({ role, path, reason: "has no real path" }),
    ),
  )
