// The Codex editing briefs' texts (Codex editing design, "Commands without
// an allow-list" and "`tl-test` under Codex"): the Codex variant of the
// denials rule, of the check commands sentence and of the test commands'
// paragraphs, pinned byte for byte. They name the shell, not the Bash
// tool, and no Bash timeout; Claude's texts are unchanged, which the
// existing brief tests pin.
import { describe, expect, it } from "@effect/vitest"
import { codexWhatToDoWithTests } from "../../src/format/brief-instructions.ts"
import { codexDenialsRule, denialsRule } from "../../src/format/denials.ts"
import { codexTestCommandsParagraphs } from "../../src/format/test-brief.ts"
import { protectedNames } from "../../src/domain/protected-names.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"

const testBrief = {
  launcher: "/state/tl-test.sh",
  commands: [
    {
      name: "unit",
      command: ["bun", "test"] as const,
      files: ["test/**/*.test.ts"],
      env: {},
      timeLimitSeconds: 300,
      maxFiles: 4,
      passAs: TestArgumentForms.Files,
    },
  ],
}

describe("codexDenialsRule", () => {
  it("is the design's sandbox rule, then the shared last sentences", () => {
    expect(codexDenialsRule).toBe(
      "Your commands run in a sandbox: you can write only in the working\n" +
        "directory and `$TMPDIR`; the git directories are read-only; there\n" +
        "is no network. Do not create, change or delete any path with a\n" +
        "component named `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,\n" +
        "`.claude`, `.codex`, `.agents`, `.mcp.json`, `.gitattributes` or\n" +
        "`.gitmodules`, in any letter case, at any depth: tarlatan discards\n" +
        "an attempt that does. Edit with `apply_patch`, search with `rg`,\n" +
        "run the check commands exactly as written and tests only through\n" +
        "`tl-test`. Do not install packages, start services, commit, push\n" +
        "or change git configuration. When a write or command is refused\n" +
        "and its effect is what you need, quote the refusal in your handoff\n" +
        "and stop. A warning that a tool could not write a temporary or\n" +
        "cache file, when the command still ran and printed its result, is\n" +
        "not a denial: note it and continue. Do not delete files: list each\n" +
        "file to delete in your handoff, and the coordinator deletes it.",
    )
  })

  it.each(protectedNames)("names the protected name %s", (name) => {
    expect(codexDenialsRule.replaceAll("\n", " ")).toContain(`\`${name}\``)
  })

  it("never names the Bash tool or Claude's file tools", () => {
    expect(codexDenialsRule).not.toMatch(/Bash|Read, Edit and Write/)
    expect(denialsRule).toContain("Bash runs only the commands named above.")
  })
})

describe("codexWhatToDoWithTests", () => {
  it("is the instruction alone without check or test commands", () => {
    expect(codexWhatToDoWithTests("Do it.", [], undefined)).toBe("Do it.")
  })

  it("adds the shell's check commands sentence, with no timeout", () => {
    expect(
      codexWhatToDoWithTests("Do it.", ["bun run check", "make"], undefined),
    ).toBe(
      "Do it.\n\n" +
        "You may run these check commands in your shell, each exactly as " +
        "written: `bun run check`, `make`. They run in the sandbox, with " +
        "no network and the git directories read-only.",
    )
  })

  it("adds the Codex test paragraphs after a blank line", () => {
    expect(codexWhatToDoWithTests("Do it.", [], testBrief)).toBe(
      `Do it.\n\n${codexTestCommandsParagraphs(testBrief)}`,
    )
  })
})

describe("codexTestCommandsParagraphs", () => {
  it("names the shell and says to wait for the result line", () => {
    expect(codexTestCommandsParagraphs(testBrief)).toBe(
      [
        "You may run these test commands in your shell, through " +
          "tarlatan's test runner, tl-test:",
        "- `unit`: files matching `test/**/*.test.ts`; time limit 300 s; " +
          "at most 4 files per run (maxFiles 4). " +
          "Call: `/state/tl-test.sh unit <file>...`",
        [
          "A run is your own feedback, not a gate, and tl-test's argument " +
            "check is not a security boundary.",
          "Read the result line tl-test prints last, not which files ran: " +
            "the runner decides which tests the files you name select.",
          "A run can outlast one shell call: keep reading its output until " +
            "tl-test prints its result line, and do not start a second run " +
            "meanwhile.",
          "A command with at most 1 file per run (maxFiles 1) takes one file.",
          "Never start a background service from a test.",
          "On macOS, mktemp -d without a template ignores TMPDIR.",
          "tl-test's REFUSED result is about your arguments, not a denial: " +
            "read its reason, fix the arguments and run again; the rule to " +
            "quote a refusal and stop applies to the sandbox, not to it.",
        ].join("\n"),
        "In your handoff, list each run (the command's name, the files and " +
          "the result line) under the heading \"Test runs (the agent's " +
          'report, unverified by tarlatan)".',
      ].join("\n\n"),
    )
  })
})
