// The review profile's settings (dogfood-23 owner ruling 8) against a
// literal for a fixture identity: read of the worktree; Bash only for
// slice 0's read-only commands; Edit, Write, NotebookEdit, the web tools,
// the editing profile's denied commands and every outward tool denied
// (ruling 9); the editing sandbox with the worktree itself denied writes;
// no check command, no Grep or Glob rule. A path it will not bind is
// refused as the editing profile refuses it.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import * as reviewSettings from "../../src/format/claude-review-settings.ts"
import { ProfilePathUnsafe } from "../../src/format/claude-settings.ts"
import {
  commonDir,
  gitDir,
  identity,
  worktree,
} from "./claude-settings-fixtures.ts"
import { outwardToolNames } from "./claude-outward-fixtures.ts"

/** A command's two Bash rules. */
const both = (command: string) => [`Bash(${command})`, `Bash(${command} *)`]

/** The literal the fixture identity's review settings must parse to. */
const expected = {
  permissions: {
    defaultMode: "dontAsk",
    disableBypassPermissionsMode: "disable",
    allow: [
      `Read(/${worktree}/**)`,
      ...both("git diff"),
      ...both("git log"),
      ...both("git show"),
      ...both("git diff-tree"),
      ...both("git status"),
      ...both("ls"),
      ...both("cat"),
      ...both("rg"),
      ...both("wc"),
      ...both("head"),
    ],
    deny: [
      "Edit",
      "Write",
      "NotebookEdit",
      "WebFetch",
      "WebSearch",
      ...both("git commit"),
      ...both("git push"),
      ...both("git config"),
      ...both("curl"),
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
        worktree,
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

const { claudeReviewSettings } = reviewSettings

/** The fixture identity's review settings, parsed. */
const parsed = (): unknown =>
  JSON.parse(Result.getOrElse(claudeReviewSettings(identity), () => "null"))

describe("claudeReviewSettings", () => {
  it("is the literal for the fixture identity", () => {
    expect(parsed()).toEqual(expected)
  })

  it("allows no edit, no Grep or Glob rule and no check command", () => {
    const text = Result.getOrElse(claudeReviewSettings(identity), () => "")
    expect(text).not.toContain("Edit(")
    expect(text).not.toContain("Grep")
    expect(text).not.toContain("Glob")
    expect(text.endsWith("}\n")).toBe(true)
  })

  it("refuses a worktree path it will not bind", () => {
    expect(claudeReviewSettings({ ...identity, path: "/a b" })).toEqual(
      Result.fail(new ProfilePathUnsafe({ path: "/a b" })),
    )
  })
})
