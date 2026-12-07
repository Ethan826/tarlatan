// The rule lists and rule builders Claude's settings files share (the
// editing profile in claude-settings.ts, the review profile in
// claude-review-settings.ts): the commands denied and allowed, and the
// shapes of one rule. Apart so each profile's module stays short. The
// names protected from writes are Domain's `protectedNames`
// (domain/protected-names.ts), which the Codex profile and the
// end-of-step check share.

/**
 * Commands both profiles deny, each in its bare and its `<command> *`
 * form.
 */
export const deniedCommands = [
  "git commit",
  "git push",
  "git config",
  "curl",
] as const

/**
 * The deny rule for a protected name at any depth: a directory's contents,
 * or the file itself.
 */
export const protectedRuleIn = (worktree: string) => (name: string) =>
  isProtectedDirectory(name)
    ? `Edit(/${worktree}/**/${name}/**)`
    : `Edit(/${worktree}/**/${name})`

/**
 * A protected name's path at the worktree's top level, for the sandbox's
 * write denials.
 */
export const topLevelPathIn = (worktree: string) => (name: string) =>
  `${worktree}/${name}`

/**
 * A check command's one Bash rule, exactly as written: no `<command> *`
 * form.
 */
export const exactRule = (command: string) => `Bash(${command})`

/**
 * A command's two Bash rules: the bare command and the command with
 * arguments.
 */
export const bareAndWithArguments = (command: string) => [
  `Bash(${command})`,
  `Bash(${command} *)`,
]

/** The protected names that are directories, whose contents the rule covers. */
const isProtectedDirectory = (name: string) =>
  name === ".claude" || name === ".codex"
