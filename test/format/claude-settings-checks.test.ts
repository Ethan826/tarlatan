// `claudeEditingSettings` with check commands: none leaves the profile as it
// was, each command gets one exact rule in order, a refused or repeated
// command is refused, and an unsafe path is refused first.
// Split from claude-settings.test.ts; its full header is in
// claude-settings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Formatter,
  Result,
  Schema,
  String as Str,
} from "effect"
import {
  CheckCommandRefused,
  claudeEditingSettings,
  ProfilePathUnsafe,
} from "../../src/format/claude-settings.ts"
import {
  worktree,
  gitDir,
  commonDir,
  identityAt,
  identity,
  Settings,
} from "./claude-settings-fixtures.ts"
import { outwardToolNames } from "./claude-outward-fixtures.ts"

/**
 * Today's profile for `identity` with no check commands, written out
 * (equal to production-profile.test.ts's `expectedProfile`): the byte pin
 * that an empty list of check commands leaves the template as it was. Its
 * deny list ends with the outward tools (dogfood-23 owner ruling 9).
 */
const profileWithoutCheckCommands = {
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
      ],
    },
    network: { allowedDomains: [] },
  },
  autoMemoryEnabled: false,
  disableClaudeAiConnectors: true,
}

const pinnedWithoutCheckCommands = () => {
  expect(claudeEditingSettings(identity, [])).toEqual(
    Result.succeed(
      `${Formatter.formatJson(profileWithoutCheckCommands, { space: 2 })}\n`,
    ),
  )
}

/** Two check commands, in configuration order. */
const twoCommands = ["bun run verify", "bun run test"]

const exactRulesAfterGitDiff = () =>
  Effect.gen(function* () {
    const text = yield* Effect.fromResult(
      claudeEditingSettings(identity, twoCommands),
    )
    const settings = yield* Schema.decodeUnknownEffect(Settings)(text)
    expect(settings.permissions.allow).toEqual([
      ...profileWithoutCheckCommands.permissions.allow,
      "Bash(bun run verify)",
      "Bash(bun run test)",
    ])
    expect(settings.permissions.deny).toEqual(
      profileWithoutCheckCommands.permissions.deny,
    )
    expect(
      Arr.filter(settings.permissions.allow, Str.startsWith("Bash(bun")),
    ).toEqual(["Bash(bun run verify)", "Bash(bun run test)"])
  })

const refusesCheckCommands = () => {
  expect(
    claudeEditingSettings(identity, ["bun run verify", "git commit"]),
  ).toEqual(Result.fail(new CheckCommandRefused({ command: "git commit" })))
  expect(claudeEditingSettings(identity, ["curl x"])).toEqual(
    Result.fail(new CheckCommandRefused({ command: "curl x" })),
  )
  expect(
    claudeEditingSettings(identity, ["bun run verify", "bun run verify"]),
  ).toEqual(Result.fail(new CheckCommandRefused({ command: "bun run verify" })))
}

const unsafePathWins = () => {
  expect(claudeEditingSettings(identityAt("/a b"), ["git commit"])).toEqual(
    Result.fail(new ProfilePathUnsafe({ path: "/a b" })),
  )
}

describe("claudeEditingSettings with check commands (dogfood-3b)", () => {
  it("with none, renders exactly today's profile", pinnedWithoutCheckCommands)
  it.effect(
    "adds one exact rule per command, in order, right after the git diff rules",
    exactRulesAfterGitDiff,
  )
  it(
    "refuses a check command the configuration decoder would refuse",
    refusesCheckCommands,
  )
  it("refuses an unsafe path before a refused check command", unsafePathWins)
})
