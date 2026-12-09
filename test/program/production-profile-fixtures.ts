// Shared steps of the production editing-profile tests: the expected
// profile and the git directories it protects, where it is published, and an
// `implement` run over a file planted at that path.
import { Array as Arr, Effect } from "effect"
import { writeFileSync } from "node:fs"
import { git } from "../runtime/git-repo.ts"
import { outwardToolNames } from "../format/claude-outward-fixtures.ts"
import { type Layout } from "./production-harness-layout.ts"
import { openedSession, succeeded } from "./production-harness-run.ts"

/**
 * The protected names the profile denies writing at the worktree's top level
 * and below.
 */
const protectedNames = [
  "CLAUDE.md",
  "CLAUDE.local.md",
  "AGENTS.md",
  ".claude",
  ".codex",
  ".agents",
  ".mcp.json",
  ".gitattributes",
  ".gitmodules",
]

/**
 * The supervisor worktree's git directories as git reports them, which
 * `worktree create` records.
 */
interface GitDirectories {
  readonly gitDir: string
  readonly commonDir: string
}

/** The layout's recorded git directories, read from the supervisor worktree. */
export const gitDirectoriesOf = (layout: Layout) =>
  Effect.gen(function* () {
    const gitDir = yield* git(
      layout.supervisor,
      "rev-parse",
      "--absolute-git-dir",
    )
    const commonDir = yield* git(
      layout.supervisor,
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    )
    return { gitDir, commonDir } satisfies GitDirectories
  })

/**
 * The fixed editing profile for the worktree at `worktree` with the
 * recorded git directories `directories` (design "Permissions"; L3 subset
 * template; owner ruling of 2026-11-23 for the two git directories).
 */
export const expectedProfile = (
  worktree: string,
  directories: GitDirectories,
) => ({
  permissions: {
    defaultMode: "dontAsk",
    disableBypassPermissionsMode: "disable",
    allow: [
      `Read(/${worktree}/**)`,
      `Edit(/${worktree}/**)`,
      "Bash(git status)",
      "Bash(git status *)",
      "Bash(git diff)",
      "Bash(git diff *)",
      "Bash(rg)",
      "Bash(rg *)",
    ],
    deny: [
      `Edit(/${worktree}/.git)`,
      `Edit(/${worktree}/**/CLAUDE.md)`,
      `Edit(/${worktree}/**/CLAUDE.local.md)`,
      `Edit(/${worktree}/**/AGENTS.md)`,
      `Edit(/${worktree}/**/.claude/**)`,
      `Edit(/${worktree}/**/.codex/**)`,
      `Edit(/${worktree}/**/.agents/**)`,
      `Edit(/${worktree}/**/.mcp.json)`,
      `Edit(/${worktree}/**/.gitattributes)`,
      `Edit(/${worktree}/**/.gitmodules)`,
      "Bash(git commit)",
      "Bash(git commit *)",
      "Bash(git push)",
      "Bash(git push *)",
      "Bash(git config)",
      "Bash(git config *)",
      "Bash(curl)",
      "Bash(curl *)",
      "WebFetch",
      "WebSearch",
      ...outwardToolNames,
    ],
  },
  sandbox: {
    enabled: true,
    failIfUnavailable: true,
    allowUnsandboxedCommands: false,
    autoAllowBashIfSandboxed: false,
    filesystem: {
      denyWrite: [
        `${worktree}/.git`,
        ...Arr.map(protectedNames, (name) => `${worktree}/${name}`),
        directories.commonDir,
        directories.gitDir,
      ],
    },
    network: { allowedDomains: [] },
  },
  autoMemoryEnabled: false,
  disableClaudeAiConnectors: true,
})

/** Where tarlatan publishes the profile. */
export const publishedPath = (layout: Layout) =>
  `${layout.state}/claude-settings.json`

/**
 * Opens a session, plants `planted` at the published path, and runs
 * `implement --waive`.
 */
export const implementedOver = (layout: Layout, planted: string) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    writeFileSync(publishedPath(layout), planted)
    yield* succeeded(layout, ["implement", "--waive"])
  })
