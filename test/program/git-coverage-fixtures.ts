// Shared steps of the git-runner coverage tests: a recorded command, and
// whether it starts with the clean overrides or reads configuration.
// Split from git-coverage.test.ts; its full header is in
// git-coverage-definition.test.ts.
import { type GitInvocation } from "../../src/runtime/git-runners.ts"

const overrides = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "commit.gpgsign=false",
]

/**
 * The command after the overrides, or the whole args when they do not start
 * with them.
 */
export const command = (invocation: GitInvocation) =>
  startsWithOverrides(invocation)
    ? invocation.args.slice(overrides.length)
    : invocation.args

export const startsWithOverrides = (invocation: GitInvocation) =>
  overrides.every((each, index) => invocation.args[index] === each)

/**
 * Whether an invocation reads config: creation reads it in the owner's
 * checkout, startup in the worktree.
 */
export const isConfigRead = (invocation: GitInvocation) =>
  command(invocation)[0] === "config"
