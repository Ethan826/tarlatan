// The environments of git commands: the clean one every command gets, the
// pinned one that adds a worktree's recorded identity and the snapshot one
// that adds an index file, with the runners built over an injected start.
// Pure functions of tarlatan's temporary directory build each environment;
// the runners read it with `tmpdir()` as each command starts (dogfood-50).
// It starts no process; git.ts holds the one `spawn` call.
import { Effect, Record } from "effect"
import { tmpdir } from "node:os"
import type { GitCommandFailed } from "../domain/worktree-errors.ts"
import type {
  GitInvocation,
  RunGit,
  RunGitBytes,
  StartGit,
  StartGitBytes,
} from "./git-runners.ts"

/**
 * The git identity recorded for a worktree when it was created: its top
 * level, its own git directory and the repository's common directory,
 * each an absolute path. The names match the fields of `WorktreeCreated`,
 * so the record passes as it is.
 */
export interface RecordedGitIdentity {
  /** The worktree's top level; becomes `GIT_WORK_TREE`. */
  readonly path: string
  /** The worktree's own git directory; becomes `GIT_DIR`. */
  readonly gitDir: string
  /** The repository's common git directory; becomes `GIT_COMMON_DIR`. */
  readonly commonDir: string
}

/**
 * Builds the runner for one recorded identity. Program receives one from
 * {@link pinnedGitWith}; a test may inject another.
 */
export type PinGit = (identity: RecordedGitIdentity) => RunGit

/**
 * Builds the snapshot runner for one temporary index file. Program
 * receives one from {@link snapshotGitWith}; a test may inject another.
 */
export type SnapshotGit = (indexFile: string) => RunGit

/**
 * Reports tarlatan's temporary directory as a command starts. Production
 * passes `tmpdir()` of `node:os`; a test may pass any directory.
 */
export type TemporaryDirectory = () => string

/** A git command's whole environment: every variable it gets. */
export type GitEnvironment = Readonly<Record<string, string>>

/**
 * git's empty tree. As `GIT_ATTR_SOURCE` it makes git read
 * `.gitattributes` from an empty tree, so no filter declared there runs
 * (design "Git probes", git 2.50.1).
 */
export const emptyTree = "4b825dc642cb6eb9a060e54bf8d69288fbe24904"

/**
 * The `-c` overrides that precede every command: no hooks, no fsmonitor
 * and no signing program (design "Git environment").
 */
export const cleanGitOverrides = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "commit.gpgsign=false",
] as const

/**
 * `TMPDIR` for git (dogfood-50, owner ruling of 2026-12-23): the reported
 * temporary directory exactly as reported when it is an absolute path, and
 * no variable at all when it is empty or relative. macOS's `/usr/bin/git`
 * caches where the real git is in the user's temporary directory, falls
 * back to `TMPDIR` where an editor's sandbox refuses that, and without it
 * starts `xcodebuild` on every call.
 */
export const temporaryDirectoryVariable = (reported: string): GitEnvironment =>
  reported.startsWith("/") ? { TMPDIR: reported } : Record.empty()

/**
 * The whole environment of every git command for the reported temporary
 * directory: `git` and the programs it runs resolve from `/usr/bin:/bin`,
 * `HOME` is the injected empty directory, no system or global config is
 * read, attributes come from the empty tree, and `TMPDIR` is set as
 * {@link temporaryDirectoryVariable} says. Nothing else is inherited.
 */
export const cleanGitEnvironmentIn = (
  temporaryDirectory: string,
  home: string,
): GitEnvironment => ({
  PATH: "/usr/bin:/bin",
  HOME: home,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_ATTR_SOURCE: emptyTree,
  ...temporaryDirectoryVariable(temporaryDirectory),
})

/** {@link cleanGitEnvironmentIn} for the directory `tmpdir()` reports now. */
export const cleanGitEnvironment = (home: string): GitEnvironment =>
  cleanGitEnvironmentIn(tmpdir(), home)

/**
 * The environment of a pinned git command (design "Git environment", E7;
 * plan B11d): the variables of {@link cleanGitEnvironmentIn} and exactly
 * three more, `GIT_DIR`, `GIT_WORK_TREE` and `GIT_COMMON_DIR`, taken from
 * the recorded identity. git then takes the worktree's git directory, the
 * common directory's config and objects, and the work tree from these
 * values, not from the directory, a `.git` file, the worktree's
 * `commondir` file or `core.worktree`. Under git 2.50.1 refs are still
 * found through the `commondir` file (probed for plan B11d).
 */
export const pinnedGitEnvironmentIn = (
  temporaryDirectory: string,
  home: string,
  identity: RecordedGitIdentity,
): GitEnvironment => ({
  ...cleanGitEnvironmentIn(temporaryDirectory, home),
  GIT_DIR: identity.gitDir,
  GIT_WORK_TREE: identity.path,
  GIT_COMMON_DIR: identity.commonDir,
})

/** {@link pinnedGitEnvironmentIn} for the directory `tmpdir()` reports now. */
export const pinnedGitEnvironment = (
  home: string,
  identity: RecordedGitIdentity,
): GitEnvironment => pinnedGitEnvironmentIn(tmpdir(), home, identity)

/**
 * The environment of a snapshot git command (plan "Snapshot identity and
 * raw checks"): {@link pinnedGitEnvironmentIn} plus `GIT_INDEX_FILE`.
 */
export const snapshotGitEnvironmentIn = (
  temporaryDirectory: string,
  home: string,
  identity: RecordedGitIdentity,
  indexFile: string,
): GitEnvironment => ({
  ...pinnedGitEnvironmentIn(temporaryDirectory, home, identity),
  GIT_INDEX_FILE: indexFile,
})

/**
 * The clean runner over `temporary` and an injected process call: each
 * command gets the {@link cleanGitOverrides} before its args and runs with
 * {@link cleanGitEnvironmentIn} for the directory `temporary` reports as
 * it starts and for `home`. `home` is an empty directory the caller
 * provides; this runner neither chooses nor checks it.
 */
export const cleanGitIn =
  (temporary: TemporaryDirectory) =>
  (start: StartGit) =>
  (home: string): RunGit =>
    overriddenWith(start, temporary, (directory) =>
      cleanGitEnvironmentIn(directory, home),
    )

/** {@link cleanGitIn} over `tmpdir()`: the production clean runner. */
export const cleanGitWith = cleanGitIn(tmpdir)

/**
 * The pinned runner over `temporary` and an injected process call: each
 * command gets the {@link cleanGitOverrides} before its args and runs with
 * {@link pinnedGitEnvironmentIn} for the directory `temporary` reports,
 * `home` and the identity it is given. The identity is the caller's
 * record, not something this runner reads or checks; a `rev-parse` run
 * through it reports these values back and so verifies nothing. Output
 * and failures pass through as with {@link cleanGitIn}.
 */
export const pinnedGitIn =
  (temporary: TemporaryDirectory) =>
  (start: StartGit) =>
  (home: string): PinGit =>
  (identity) =>
    overriddenWith(start, temporary, (directory) =>
      pinnedGitEnvironmentIn(directory, home, identity),
    )

/** {@link pinnedGitIn} over `tmpdir()`: the production pinned runner. */
export const pinnedGitWith = pinnedGitIn(tmpdir)

/**
 * The pinned runner of raw output over `temporary` and an injected
 * process call (dogfood-18a ruling 1): the same environment and overrides
 * as {@link pinnedGitIn}, with stdout returned as bytes; a tracked diff is
 * hashed as git printed it.
 */
export const pinnedGitBytesIn =
  (temporary: TemporaryDirectory) =>
  (start: StartGitBytes) =>
  (home: string) =>
  (identity: RecordedGitIdentity): RunGitBytes =>
    overriddenWith(start, temporary, (directory) =>
      pinnedGitEnvironmentIn(directory, home, identity),
    )

/** {@link pinnedGitBytesIn} over `tmpdir()`: the production bytes runner. */
export const pinnedGitBytesWith = pinnedGitBytesIn(tmpdir)

/**
 * The snapshot runner over `temporary` and an injected process call (plan
 * "Snapshot identity and raw checks"): the {@link pinnedGitIn} runner plus
 * `GIT_INDEX_FILE` ({@link snapshotGitEnvironmentIn}), with the
 * {@link cleanGitOverrides} before each command's args. git's documented
 * `GIT_INDEX_FILE` makes `read-tree`, `add` and `write-tree` use
 * `indexFile`, never the worktree's own index. `indexFile` is the
 * caller's fresh path; this runner neither makes nor checks it.
 */
export const snapshotGitIn =
  (temporary: TemporaryDirectory) =>
  (start: StartGit) =>
  (home: string) =>
  (identity: RecordedGitIdentity): SnapshotGit =>
  (indexFile) =>
    overriddenWith(start, temporary, (directory) =>
      snapshotGitEnvironmentIn(directory, home, identity, indexFile),
    )

/** {@link snapshotGitIn} over `tmpdir()`: the production snapshot runner. */
export const snapshotGitWith = snapshotGitIn(tmpdir)

/**
 * A runner over `start` that puts the clean overrides before each
 * command's args and runs it with `environment` of the directory
 * `temporary` reports as the command starts.
 */
const overriddenWith =
  <Output>(
    start: (
      invocation: GitInvocation,
    ) => Effect.Effect<Output, GitCommandFailed>,
    temporary: TemporaryDirectory,
    environment: (temporaryDirectory: string) => GitEnvironment,
  ) =>
  (cwd: string, args: ReadonlyArray<string>) =>
    Effect.suspend(() =>
      start({
        cwd,
        args: [...cleanGitOverrides, ...args],
        env: environment(temporary()),
      }),
    )
