// Claude's review profile (dogfood-23 owner ruling 8): the argv's exact
// elements, the editing argv's own (which names `--model claude-opus-5-5`
// after `--verbose` since 0.3.8), and no bypass, resume or continue flag.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import {
  claudeEditingArgv,
  claudeReviewArgv,
  claudeModel,
} from "../../src/domain/profiles.ts"

const input = {
  brief: "Review the tree.",
  settingsFile: "/state/claude-review-settings.json",
}

describe("claudeReviewArgv", () => {
  it("is the exact review argv", () => {
    expect(claudeReviewArgv(input)).toEqual([
      Clients.Claude,
      "-p",
      "Review the tree.",
      "--output-format",
      "stream-json",
      "--verbose",
      "--model",
      "claude-opus-5-5",
      "--permission-mode",
      "dontAsk",
      "--permission-prompts",
      "none",
      "--settings",
      "/state/claude-review-settings.json",
      "--setting-sources",
      "project,local",
      "--strict-mcp-config",
    ])
    expect(claudeModel).toBe("claude-opus-5-5")
  })

  it("is the editing argv, model included", () => {
    expect(claudeReviewArgv(input)).toEqual(claudeEditingArgv(input))
  })

  it("holds no bypass, resume or continue flag", () => {
    const argv = claudeReviewArgv(input).join(" ")
    expect(argv).not.toContain("dangerously")
    expect(argv).not.toContain("--resume")
    expect(argv).not.toContain("--continue")
  })
})
