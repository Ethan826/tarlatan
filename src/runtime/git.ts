// The git command environments (design "Git environment", E7; plans B11b
// and B11d). Every git command tarlatan runs gets exactly the five
// variables of {@link cleanGitEnvironment} and nothing from the parent,
// and the three `-c` overrides come before the command's own args: through
// `cleanGitWith`, or through `pinnedGitWith`, which adds the recorded
// `GIT_DIR`, `GIT_WORK_TREE` and `GIT_COMMON_DIR` of one worktree, or
// through `snapshotGitWith`, which adds `GIT_INDEX_FILE` to that (plan A2,
// "Snapshot identity and raw checks"). This is the one module that starts a process for git
// (`test/runtime/git-process-gate.test.ts`). `--no-verify` is not applied
// here. git's stdout and stderr are read to their end, with no bound
// (dogfood-15), and decoded as strict UTF-8 (review finding B17): bytes
// that are not UTF-8 fail the run rather than turning into U+FFFD, which
// could collide with a genuine U+FFFD path.
import { Effect, Option } from "effect"
import { spawn } from "node:child_process"
import { GitCommandFailed } from "../domain/worktree.ts"
import { type ChildNotStarted, type DrainableChild, type DrainedChild, drainChild, drainedStdio, endingOf, type KeptBytes } from "./child-output.ts"
import { strictUtf8 } from "./strict-utf8.ts"

/** What a finished git command printed and its exit code. */
export interface GitOutput {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/**
 * Runs git with `args` in directory `cwd`. Succeeds with any exit code;
 * fails with {@link GitCommandFailed} only when git could not start, a
 * signal ended it, or it printed bytes that are not UTF-8. Production builds it with {@link cleanGit}; a test
 * injects one to see or alter the commands.
 */
export type RunGit = (
  cwd: string,
  args: ReadonlyArray<string>,
) => Effect.Effect<GitOutput, GitCommandFailed>

/** One git process to start: its directory, its args and its whole environment. */
export interface GitInvocation {
  readonly cwd: string
  readonly args: ReadonlyArray<string>
  /** The child's entire environment; nothing else is inherited. */
  readonly env: Readonly<Record<string, string>>
}

/**
 * Starts git for one {@link GitInvocation} and reports how it ended, with
 * the same success and failure rules as {@link RunGit}.
 */
export type StartGit = (invocation: GitInvocation) => Effect.Effect<GitOutput, GitCommandFailed>

/**
 * git's empty tree. As `GIT_ATTR_SOURCE` it makes git read
 * `.gitattributes` from an empty tree, so no filter declared there runs
 * (design "Git probes", git 2.50.1).
 */
export const emptyTree = "4b825dc642cb6eb9a060e54bf8d69288fbe24904"

/**
 * The `stderr` of the {@link GitCommandFailed} for a run that printed
 * bytes which are not UTF-8 (review finding B17).
 */
export const undecodableOutput = "git printed output that is not valid UTF-8"

/** Every byte git prints is kept: its output has no bound (dogfood-15, owner ruling 3). */
const keepEveryByte: KeptBytes = Option.none()

/**
 * The `-c` overrides that precede every command: no hooks, no fsmonitor
 * and no signing program (design "Git environment").
 */
export const cleanGitOverrides = [
  "-c", "core.hooksPath=/dev/null",
  "-c", "core.fsmonitor=false",
  "-c", "commit.gpgsign=false",
] as const

/**
 * The whole environment of every git command: `git` and the programs it
 * runs resolve from `/usr/bin:/bin`, `HOME` is the injected empty
 * directory, no system or global config is read, and attributes come
 * from the empty tree.
 */
export const cleanGitEnvironment = (home: string): Readonly<Record<string, string>> => ({
  PATH: "/usr/bin:/bin",
  HOME: home,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_ATTR_SOURCE: emptyTree,
})

/**
 * Starts `git` through `spawn` with exactly the invocation's environment,
 * in tarlatan's own process group, and reads stdout and stderr to their
 * end as raw bytes, keeping every byte, however much git prints
 * (dogfood-15, owner rulings 1 and 3: no output bound, so nothing ever
 * signals git). Each stream's bytes are joined, then decoded once as
 * strict UTF-8, a leading byte order mark kept, so a character split
 * across chunks decodes whole. Bytes that are not UTF-8 in either stream
 * fail the run with {@link GitCommandFailed}, git's exit code and
 * {@link undecodableOutput}, before any caller sees a path or content
 * (review finding B17). A git that could not start, or that a signal from
 * another process ended, fails with no exit code. Bun 1.3.6 resolves
 * `git` on the given environment's PATH, not the parent's (checked by
 * `test/runtime/git.test.ts`).
 */
export const startGit: StartGit = ({ cwd, args, env }) =>
  readGitChild(args, () => spawn("git", args, { cwd, env, stdio: drainedStdio }))

/**
 * The output adapter of {@link startGit}: reads the git child that `start`
 * returns to its end, keeping every byte, and turns how it ended into a
 * {@link GitOutput} or a {@link GitCommandFailed} for `args`, by the rules
 * of {@link startGit}. Each stream's chunks are joined before the one
 * strict decode, never decoded chunk by chunk. {@link startGit} passes a
 * `spawn` of git; a test passes a fake child that delivers chosen chunks,
 * such as a character split between two of them.
 */
export const readGitChild = (args: ReadonlyArray<string>, start: () => DrainableChild) =>
  Effect.flatMap(Effect.mapError(drainChild(start, keepEveryByte), notStarted(args)), gitOutcome(args))

/**
 * The clean runner over an injected process call: each command gets the
 * {@link cleanGitOverrides} before its args and runs with
 * {@link cleanGitEnvironment} for `home`. `home` is an empty directory
 * the caller provides; this runner neither chooses nor checks it.
 */
export const cleanGitWith = (start: StartGit) => (home: string): RunGit => {
  const env = cleanGitEnvironment(home)
  return (cwd, args) => start({ cwd, args: [...cleanGitOverrides, ...args], env })
}

/** The production git runner: {@link cleanGitWith} over {@link startGit}. */
export const cleanGit = cleanGitWith(startGit)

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
 * The environment of a pinned git command (design "Git environment", E7;
 * plan B11d): the five variables of {@link cleanGitEnvironment} and
 * exactly three more, `GIT_DIR`, `GIT_WORK_TREE` and `GIT_COMMON_DIR`,
 * taken from the recorded identity. git then takes the worktree's git
 * directory, the common directory's config and objects, and the work tree
 * from these values, not from the directory, a `.git` file, the
 * worktree's `commondir` file or `core.worktree`. Under git 2.50.1 refs
 * are still found through the `commondir` file (probed for plan B11d).
 */
export const pinnedGitEnvironment = (
  home: string,
  identity: RecordedGitIdentity,
): Readonly<Record<string, string>> => ({
  ...cleanGitEnvironment(home),
  GIT_DIR: identity.gitDir,
  GIT_WORK_TREE: identity.path,
  GIT_COMMON_DIR: identity.commonDir,
})

/**
 * The pinned runner over an injected process call: each command gets the
 * {@link cleanGitOverrides} before its args and runs with
 * {@link pinnedGitEnvironment} for `home` and the identity it is given.
 * The identity is the caller's record, not something this runner reads
 * or checks; a `rev-parse` run through it reports these values back and
 * so verifies nothing. Output and failures pass through as with
 * {@link cleanGitWith}.
 */
export const pinnedGitWith =
  (start: StartGit) =>
  (home: string): PinGit =>
  (identity) => {
    const env = pinnedGitEnvironment(home, identity)
    return (cwd, args) => start({ cwd, args: [...cleanGitOverrides, ...args], env })
  }

/**
 * Builds the snapshot runner for one temporary index file. Program
 * receives one from {@link snapshotGitWith}; a test may inject another.
 */
export type SnapshotGit = (indexFile: string) => RunGit

/**
 * The snapshot runner over an injected process call (plan "Snapshot
 * identity and raw checks"): the {@link pinnedGitWith} runner plus
 * `GIT_INDEX_FILE`, exactly nine variables, with the
 * {@link cleanGitOverrides} before each command's args. git's documented
 * `GIT_INDEX_FILE` makes `read-tree`, `add` and `write-tree` use
 * `indexFile` instead of the worktree's own index, which they never read
 * or write. `indexFile` is the caller's fresh path; this runner neither
 * makes nor checks it.
 */
export const snapshotGitWith =
  (start: StartGit) =>
  (home: string) =>
  (identity: RecordedGitIdentity): SnapshotGit =>
  (indexFile) => {
    const env = { ...pinnedGitEnvironment(home, identity), GIT_INDEX_FILE: indexFile }
    return (cwd, args) => start({ cwd, args: [...cleanGitOverrides, ...args], env })
  }

/** The output of a git that exited, or the failure for one a signal ended. */
const gitOutcome =
  (args: ReadonlyArray<string>) =>
  (child: DrainedChild): Effect.Effect<GitOutput, GitCommandFailed> =>
    Option.match(child.code, {
      onNone: () => Effect.fail(signaled(args, child)),
      onSome: decodedWith(args, child.stdout.kept, child.stderr.kept),
    })

/** The run's output with both streams decoded, or the undecodable failure with git's exit code. */
const decodedWith =
  (args: ReadonlyArray<string>, stdout: Uint8Array, stderr: Uint8Array) =>
  (exitCode: number): Effect.Effect<GitOutput, GitCommandFailed> =>
    Option.match(Option.all({ stdout: strictUtf8(stdout), stderr: strictUtf8(stderr) }), {
      onNone: () => Effect.fail(new GitCommandFailed({ args, exitCode: Option.some(exitCode), stderr: undecodableOutput })),
      onSome: (streams) => Effect.succeed({ exitCode, ...streams }),
    })

/** The stderr of a git that did not exit, or {@link undecodableOutput} when it is not UTF-8. */
const diagnostic = (stderr: Uint8Array): string => Option.getOrElse(strictUtf8(stderr), () => undecodableOutput)

/** The failure for a git that could not start: no exit code, and why. */
const notStarted = (args: ReadonlyArray<string>) => (failure: ChildNotStarted) =>
  new GitCommandFailed({ args, exitCode: Option.none(), stderr: failure.reason })

/** The failure for a git that a signal ended: how it ended, then its stderr. */
const signaled = (args: ReadonlyArray<string>, child: DrainedChild) =>
  new GitCommandFailed({
    args,
    exitCode: Option.none(),
    stderr: `git ${endingOf(child)}\n${diagnostic(child.stderr.kept)}`,
  })
