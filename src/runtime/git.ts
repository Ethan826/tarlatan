// The git command environments (design "Git environment", E7; plans B11b
// and B11d). Every git command tarlatan runs gets exactly the five
// variables of {@link cleanGitEnvironment} and nothing from the parent,
// and the three `-c` overrides come before the command's own args: through
// `cleanGitWith`, or through `pinnedGitWith`, which adds the recorded
// `GIT_DIR`, `GIT_WORK_TREE` and `GIT_COMMON_DIR` of one worktree, or
// through `snapshotGitWith`, which adds `GIT_INDEX_FILE` to that (plan A2,
// "Snapshot identity and raw checks"). This is the one module that starts
// a process for git (`test/runtime/git-process-gate.test.ts`), through one
// `spawn` call that the text and raw runners share. `--no-verify` is not
// applied here. git-child.ts reads the output to its end, with no bound
// (dogfood-15): the text runner decodes it as strict UTF-8 (review finding
// B17), never as U+FFFD, which could collide with a genuine U+FFFD path;
// the raw runner keeps stdout as bytes (dogfood-18a ruling 1).
import type { Effect } from "effect"
import { spawn } from "node:child_process"
import type { GitCommandFailed } from "../domain/worktree.ts"
import { type DrainableChild, drainedStdio } from "./child-output.ts"
import { readGitChild, readGitChildBytes } from "./git-child.ts"

/** What a finished git command printed and its exit code. */
export interface GitOutput {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/** What a finished git command printed, stdout as raw bytes and stderr decoded, and its exit code. */
export interface GitBytesOutput {
  readonly exitCode: number
  readonly stdout: Uint8Array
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
export type StartGit = (
  invocation: GitInvocation,
) => Effect.Effect<GitOutput, GitCommandFailed>

/**
 * Runs git with `args` in directory `cwd` and returns stdout as the bytes
 * git printed (dogfood-18a ruling 1). Succeeds with any exit code; fails
 * with {@link GitCommandFailed} only when git could not start, a signal
 * ended it, or its stderr is not UTF-8, exactly as {@link RunGit} does.
 */
export type RunGitBytes = (
  cwd: string,
  args: ReadonlyArray<string>,
) => Effect.Effect<GitBytesOutput, GitCommandFailed>

/** Starts git for one {@link GitInvocation}, with the success and failure rules of {@link RunGitBytes}. */
export type StartGitBytes = (
  invocation: GitInvocation,
) => Effect.Effect<GitBytesOutput, GitCommandFailed>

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
 * The whole environment of every git command: `git` and the programs it
 * runs resolve from `/usr/bin:/bin`, `HOME` is the injected empty
 * directory, no system or global config is read, and attributes come
 * from the empty tree.
 */
export const cleanGitEnvironment = (
  home: string,
): Readonly<Record<string, string>> => ({
  PATH: "/usr/bin:/bin",
  HOME: home,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_ATTR_SOURCE: emptyTree,
})

/**
 * Starts `git` with exactly the invocation's environment, in tarlatan's
 * own process group, and reads stdout and stderr to their end as raw
 * bytes, keeping every byte, however much git prints (dogfood-15, owner
 * rulings 1 and 3: no output bound, so nothing ever signals git). Each
 * stream's bytes are joined, then decoded once as strict UTF-8, a leading
 * byte order mark kept, so a character split across chunks decodes whole
 * (`readGitChild`). Bytes that are not UTF-8 in either stream fail the run
 * with {@link GitCommandFailed}, git's exit code and `undecodableOutput`,
 * before any caller sees a path or content (review finding B17). A git
 * that could not start, or that a signal from another process ended,
 * fails with no exit code. Bun 1.3.6 resolves `git` on the given
 * environment's PATH, not the parent's (checked by
 * `test/runtime/git.test.ts`).
 */
export const startGit: StartGit = (invocation) =>
  readGitChild(invocation.args, gitChild(invocation))

/**
 * Starts `git` as {@link startGit} does, through the same process call,
 * and returns stdout as the bytes git printed, never decoded
 * (`readGitChildBytes`; dogfood-18a ruling 1). Only stderr is decoded,
 * and every failure is the one {@link startGit} reports.
 */
export const startGitBytes: StartGitBytes = (invocation) =>
  readGitChildBytes(invocation.args, gitChild(invocation))

/**
 * The clean runner over an injected process call: each command gets the
 * {@link cleanGitOverrides} before its args and runs with
 * {@link cleanGitEnvironment} for `home`. `home` is an empty directory
 * the caller provides; this runner neither chooses nor checks it.
 */
export const cleanGitWith =
  (start: StartGit) =>
  (home: string): RunGit =>
    overriddenWith(start, cleanGitEnvironment(home))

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
  (identity) =>
    overriddenWith(start, pinnedGitEnvironment(home, identity))

/**
 * The pinned runner of raw output over an injected process call
 * (dogfood-18a ruling 1): the same environment and overrides as
 * {@link pinnedGitWith} for `home` and the identity, with stdout returned
 * as bytes; a tracked diff is hashed as git printed it.
 */
export const pinnedGitBytesWith =
  (start: StartGitBytes) =>
  (home: string) =>
  (identity: RecordedGitIdentity): RunGitBytes =>
    overriddenWith(start, pinnedGitEnvironment(home, identity))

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
  (indexFile) =>
    overriddenWith(start, {
      ...pinnedGitEnvironment(home, identity),
      GIT_INDEX_FILE: indexFile,
    })

/**
 * The one process call for git, shared by {@link startGit} and
 * {@link startGitBytes}: `spawn` with exactly the invocation's
 * environment, no input, and both output pipes drained.
 */
const gitChild =
  ({ cwd, args, env }: GitInvocation) =>
  (): DrainableChild =>
    spawn("git", args, { cwd, env, stdio: drainedStdio })

/** A runner over `start` that puts the clean overrides before each command's args and runs it with `env`. */
const overriddenWith =
  <Output>(
    start: (
      invocation: GitInvocation,
    ) => Effect.Effect<Output, GitCommandFailed>,
    env: Readonly<Record<string, string>>,
  ) =>
  (cwd: string, args: ReadonlyArray<string>) =>
    start({ cwd, args: [...cleanGitOverrides, ...args], env })
