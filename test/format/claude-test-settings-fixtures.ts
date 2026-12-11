// Shared values of the test-settings tests: identities, state and install
// directories, the data-volume spelling, test plans and the expected profile.
// Split from claude-test-settings.test.ts; its full header is in
// claude-test-settings.test.ts.
import { Option } from "effect"
import type { IdentityLookup } from "../../src/domain/path-containment.ts"
import type { ConfiguredTestCommand } from "../../src/domain/test-commands.ts"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import {
  type TestProfileInput,
  type TestProfilePlan,
} from "../../src/format/claude-test-paths.ts"
import { outwardToolNames } from "./claude-outward-fixtures.ts"

const worktree = "/Users/o/wt/dogfood"

const gitDir = "/Users/o/repo/.git/worktrees/dogfood"

const commonDir = "/Users/o/repo/.git"

export const identity: RecordedGitIdentity = {
  path: worktree,
  gitDir,
  commonDir,
}

export const stateDir = "/Users/o/state"

const launcher = `${stateDir}/tl-test.sh`

const launchFile = `${stateDir}/tl-test.json`

export const tarlatanRoot = "/Users/o/tarlatan-release/v0.3.0"

const tmpDir = "/Users/o/.tarlatan/scratch/s-1.op-2.Ab3xYz"

const bunCache = "/Users/o/.cache/bun"

/** An identity lookup in which nothing exists: only text decides, as before
 * ruling R2 reached the guard. */
const noIdentity: IdentityLookup = () => Option.none()

/** The macOS Data volume's prefix, under which `/Users/o` is also
 * `/System/Volumes/Data/Users/o`. */
export const dataVolume = "/System/Volumes/Data"

/** Every ordinary spelling an identity was handed out for, its position the
 * inode. */
const spellings: Array<string> = []

/** A path without the Data volume's prefix. */
const ordinary = (path: string): string =>
  path.startsWith(`${dataVolume}/`) ? path.slice(dataVolume.length) : path

/** The inode of an ordinary spelling, handed out on first use. */
const inodeOf = (spelling: string): number => {
  if (!spellings.includes(spelling)) spellings.push(spelling)
  return spellings.indexOf(spelling)
}

/**
 * An identity lookup in which every path exists and a path under the Data
 * volume's prefix is the entry its ordinary spelling names, as a firmlink
 * makes it (owner's ruling R2; correction 5, finding F2).
 */
export const throughDataVolume: IdentityLookup = (path) =>
  Option.some({ device: 1n, inode: BigInt(inodeOf(ordinary(path))) })

export const unit: ConfiguredTestCommand = {
  name: "unit",
  command: ["bun", "--bun", "vitest", "run"],
  files: ["test/**/*.test.ts"],
  env: {},
  timeLimitSeconds: 120,
  maxFiles: 50,
  passAs: TestArgumentForms.Files,
  writablePaths: [bunCache],
}

/** The additions of one launch: two `writablePaths` entries with one real path,
 * which renders once. */
export const tests: TestProfileInput = {
  testCommands: [unit],
  launcher,
  launchFile,
  stateDir,
  tarlatanRoot,
  tmpDir,
  writablePaths: [bunCache, bunCache],
  identityOf: noIdentity,
}

/** The launch's additions without the temporary directory, as known before
 * admission. */
export const plan: TestProfilePlan = {
  testCommands: [unit],
  launcher,
  launchFile,
  stateDir,
  tarlatanRoot,
  writablePaths: [bunCache],
  identityOf: noIdentity,
}

/** The whole profile with one check command and the launch's additions, written
 * out. */
export const expectedProfile = {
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
      "Bash(bun run verify)",
      `Bash(${launcher} *)`,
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
        `${worktree}/CLAUDE.md`,
        `${worktree}/CLAUDE.local.md`,
        `${worktree}/AGENTS.md`,
        `${worktree}/.claude`,
        `${worktree}/.codex`,
        `${worktree}/.agents`,
        `${worktree}/.mcp.json`,
        `${worktree}/.gitattributes`,
        `${worktree}/.gitmodules`,
        commonDir,
        gitDir,
        launcher,
        launchFile,
        stateDir,
        tarlatanRoot,
      ],
      allowWrite: [bunCache, tmpDir],
    },
    network: { allowedDomains: [] },
  },
  autoMemoryEnabled: false,
  disableClaudeAiConnectors: true,
}
