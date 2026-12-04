// Shared values of the Claude settings tests: a worktree, its git and common
// directories, an identity and the settings shape.
// Split from claude-settings.test.ts; its full header is in
// claude-settings.test.ts.
import { Schema } from "effect"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"

export const worktree = "/state/tarlatan_t-1/worktree"

export const gitDir = "/owner/.git/worktrees/worktree"

export const commonDir = "/owner/.git"

/** The recorded identity of the worktree at `path`, with the fixed git
 * directories. */
export const identityAt = (path: string): RecordedGitIdentity => ({
  path,
  gitDir,
  commonDir,
})

export const identity = identityAt(worktree)

/** The parts of the settings file these cases read. */
export const Settings = Schema.fromJsonString(
  Schema.Struct({
    permissions: Schema.Struct({
      allow: Schema.Array(Schema.String),
      deny: Schema.Array(Schema.String),
    }),
    sandbox: Schema.Struct({
      enabled: Schema.Boolean,
      failIfUnavailable: Schema.Boolean,
      allowUnsandboxedCommands: Schema.Boolean,
      filesystem: Schema.Struct({ denyWrite: Schema.Array(Schema.String) }),
      network: Schema.Struct({ allowedDomains: Schema.Array(Schema.String) }),
    }),
  }),
)
