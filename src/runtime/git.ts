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
import { spawn } from "node:child_process"
import { type DrainableChild, drainedStdio } from "./child-output.ts"
import { cleanGitWith } from "./git-environment.ts"
import { readGitChild, readGitChildBytes } from "./git-child.ts"
import type { GitInvocation, StartGit, StartGitBytes } from "./git-runners.ts"

export {
  type PinGit,
  type RecordedGitIdentity,
  type SnapshotGit,
  cleanGitEnvironment,
  cleanGitOverrides,
  cleanGitWith,
  emptyTree,
  pinnedGitBytesWith,
  pinnedGitEnvironment,
  pinnedGitWith,
  snapshotGitWith,
} from "./git-environment.ts"
export type {
  GitBytesOutput,
  GitInvocation,
  GitOutput,
  RunGit,
  RunGitBytes,
  StartGit,
  StartGitBytes,
} from "./git-runners.ts"

/**
 * Starts `git` with exactly the invocation's environment, in tarlatan's
 * own process group, and reads stdout and stderr to their end as raw
 * bytes, keeping every byte, however much git prints (dogfood-15, owner
 * rulings 1 and 3: no output bound, so nothing ever signals git). Each
 * stream's bytes are joined, then decoded once as strict UTF-8, a leading
 * byte order mark kept, so a character split across chunks decodes whole
 * (`readGitChild`). Bytes that are not UTF-8 in either stream fail the run
 * with `GitCommandFailed`, git's exit code and `undecodableOutput`,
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

/** The production git runner: {@link cleanGitWith} over {@link startGit}. */
export const cleanGit = cleanGitWith(startGit)

/**
 * The one process call for git, shared by {@link startGit} and
 * {@link startGitBytes}: `spawn` with exactly the invocation's
 * environment, no input, and both output pipes drained.
 */
const gitChild =
  ({ cwd, args, env }: GitInvocation) =>
  (): DrainableChild =>
    spawn("git", args, { cwd, env, stdio: drainedStdio })
