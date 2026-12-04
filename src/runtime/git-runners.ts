// The shapes of git runners: what a finished command printed, the runner
// that runs one command and the starter that runs one invocation. git.ts
// and git-environment.ts build runners of these shapes.
import type { Effect } from "effect"
import type { GitCommandFailed } from "../domain/worktree-errors.ts"

/** What a finished git command printed and its exit code. */
export interface GitOutput {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/**
 * What a finished git command printed, stdout as raw bytes and stderr decoded,
 * and its exit code.
 */
export interface GitBytesOutput {
  readonly exitCode: number
  readonly stdout: Uint8Array
  readonly stderr: string
}

/**
 * Runs git with `args` in directory `cwd`. Succeeds with any exit code; fails
 * with {@link GitCommandFailed} only when git could not start, a signal ended
 * it, or it printed bytes that are not UTF-8. Production builds it with
 * {@link runtime/git!cleanGit}; a test injects one to see or alter the
 * commands.
 */
export type RunGit = (
  cwd: string,
  args: ReadonlyArray<string>,
) => Effect.Effect<GitOutput, GitCommandFailed>

/**
 * One git process to start: its directory, its args and its whole environment.
 */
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

/**
 * Starts git for one {@link GitInvocation}, with the success and failure rules
 * of {@link RunGitBytes}.
 */
export type StartGitBytes = (
  invocation: GitInvocation,
) => Effect.Effect<GitBytesOutput, GitCommandFailed>
