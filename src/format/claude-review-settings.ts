// The settings file of Claude's review profile (client selection design,
// "The Claude reviewer"; dogfood-23 owner ruling 8): the read-only settings
// slice 0's probe ran (research/live/claude-reviewer-probe-2026-12-06.md, run
// 2), bound to the session's recorded git identity. The reviewer may read
// the worktree and run read-only commands through Bash; Edit, Write,
// NotebookEdit, the web tools, the editing profile's denied commands and
// the outward tools are denied, and the sandbox of the editing profile
// denies writes to the worktree itself as well. The pinned client has no
// Grep or Glob tool, so the profile names neither; the review brief tells
// the reviewer to search with `rg`. No check command is allowed: a review
// runs none.
import { Array as Arr, Option, Result } from "effect"
import type { RecordedGitIdentity } from "../domain/session.ts"
import {
  outwardTools,
  ProfilePathUnsafe,
  sandboxFor,
  settingsText,
  unsafePathOf,
} from "./claude-settings.ts"
import {
  bareAndWithArguments,
  deniedCommands,
} from "./claude-settings-rules.ts"

/**
 * The read-only commands the reviewer may run, each bare and with
 * arguments: slice 0's list.
 */
const reviewCommands = [
  "git diff",
  "git log",
  "git show",
  "git diff-tree",
  "git status",
  "ls",
  "cat",
  "rg",
  "wc",
  "head",
] as const

/** The tools the review profile denies by name, before the outward tools. */
const deniedTools = [
  "Edit",
  "Write",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
] as const

/**
 * The review settings file's text for the session's recorded worktree
 * `identity`, with a final newline; the same identity always gives the
 * same bytes. Fails with {@link ProfilePathUnsafe} naming the first of the
 * worktree path, its git directory and the common git directory that the
 * profile will not bind.
 */
export const claudeReviewSettings = (
  identity: RecordedGitIdentity,
): Result.Result<string, ProfilePathUnsafe> =>
  Option.match(unsafePathOf(identity), {
    onNone: () => Result.succeed(settingsText(reviewProfileFor(identity))),
    onSome: (path) => Result.fail(new ProfilePathUnsafe({ path })),
  })

/** The review profile's value for one recorded worktree. */
const reviewProfileFor = (identity: RecordedGitIdentity) => ({
  permissions: {
    defaultMode: "dontAsk",
    disableBypassPermissionsMode: "disable",
    allow: [
      `Read(/${identity.path}/**)`,
      ...Arr.flatMap(reviewCommands, bareAndWithArguments),
    ],
    deny: [
      ...deniedTools,
      ...Arr.flatMap(deniedCommands, bareAndWithArguments),
      ...outwardTools,
    ],
  },
  sandbox: reviewSandbox(identity),
  autoMemoryEnabled: false,
  disableClaudeAiConnectors: true,
})

/** The editing profile's sandbox with the worktree itself denied writes. */
const reviewSandbox = (identity: RecordedGitIdentity) => {
  const editing = sandboxFor(identity)
  return {
    ...editing,
    filesystem: {
      denyWrite: [identity.path, ...editing.filesystem.denyWrite],
    },
  }
}
