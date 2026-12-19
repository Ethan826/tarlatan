// The protected names in Codex's denials rule (dogfood-30 ruling 1): the
// rule's name list is built from `protectedNames`, in its order, so
// Codex's implement and correct briefs name `.agents` right after
// `.codex`; a list changed in a test changes the rendered sentence with
// it; and the rest of the sentence and its wrapping stay as they were,
// which the eight names before dogfood-30 pin byte for byte.
// Counterexample: a hand-written list in the brief.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { protectedNames } from "../../src/domain/protected-names.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import { codexDenialsRuleFor } from "../../src/format/denials.ts"
import { treeA } from "../features/session-fixtures.ts"
import { denialsWithoutTests } from "./codex-denials-goldens.ts"

const codexDenialsRule = codexDenialsRuleFor(protectedNames, false)

const implementInput = {
  task: "Add a greeting.\n",
  rulings: [],
  checkCommands: [],
}
const correctInput = {
  ...implementInput,
  findingsFile: "F1: fix it.\n",
  priorHandoff: "Done.\n",
  tree: treeA,
}

const codexImplement = implementBrief({
  ...implementInput,
  client: Clients.Codex,
})
const codexCorrect = correctBrief({ ...correctInput, client: Clients.Codex })

/** The text on one line, its line breaks read as spaces. */
const flat = (text: string) => text.replaceAll("\n", " ")

/** Where each protected name, in backticks, first appears in `text`. */
const positionsIn = (text: string) =>
  protectedNames.map((name) => flat(text).indexOf(`\`${name}\``))

/** The names before dogfood-30, in their order. */
const eightNames: readonly [string, ...Array<string>] = [
  "CLAUDE.md",
  "CLAUDE.local.md",
  "AGENTS.md",
  ".claude",
  ".codex",
  ".mcp.json",
  ".gitattributes",
  ".gitmodules",
]

describe("codexDenialsRule's protected names", () => {
  it("names .agents right after .codex", () => {
    expect(flat(codexDenialsRule)).toContain(
      "`.claude`, `.codex`, `.agents`, `.mcp.json`,",
    )
  })

  it("names every protected name in the list's order", () => {
    const positions = positionsIn(codexDenialsRule)
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it.each([
    ["implement", codexImplement],
    ["correct", codexCorrect],
  ])("is in Codex's %s brief with .agents", (_role, text) => {
    expect(text).toContain(`## Denials\n\n${codexDenialsRule}`)
    expect(flat(text)).toContain("`.codex`, `.agents`,")
  })
})

describe("codexDenialsRuleFor", () => {
  it("is codexDenialsRule for the protected names", () => {
    expect(codexDenialsRuleFor(protectedNames, false)).toBe(denialsWithoutTests)
  })

  it("changes with the list: a name added is named last", () => {
    const changed = codexDenialsRuleFor([...protectedNames, "extra.md"], false)
    expect(changed).not.toBe(codexDenialsRule)
    expect(flat(changed)).toContain("`.gitattributes`, `.gitmodules` or")
    expect(flat(changed)).toContain("`.gitmodules` or `extra.md`, in any")
  })

  it("keeps the sentence and its wrapping for the eight earlier names", () => {
    expect(codexDenialsRuleFor(eightNames, true)).toBe(
      "Your commands run in a sandbox: you can write only in the working\n" +
        "directory and `$TMPDIR`; the git directories are read-only; there\n" +
        "is no network. Do not create, change or delete any path with a\n" +
        "component named `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,\n" +
        "`.claude`, `.codex`, `.mcp.json`, `.gitattributes` or\n" +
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
})

const longerNames = [...protectedNames, "extra.md", "extra-rules.json"] as const

describe("greedy filling without test commands (dogfood-43b ruling 2)", () => {
  it.each([
    {
      names: protectedNames,
      words: flat(denialsWithoutTests),
    },
    {
      names: longerNames,
      words: flat(denialsWithoutTests).replace(
        "`.gitattributes` or `.gitmodules`",
        "`.gitattributes`, `.gitmodules`, `extra.md` or `extra-rules.json`",
      ),
    },
  ])("fills the words for $names", ({ names, words }) => {
    const rendered = codexDenialsRuleFor(names, false)
    expect(flat(rendered)).toBe(words)
    const lines = rendered.split("\n")
    lines.forEach((line, index) => {
      expect(line.length).toBeLessThanOrEqual(66)
      const next = lines[index + 1]
      if (next !== undefined) {
        const firstWord = next.split(" ")[0] ?? ""
        expect(line.length + 1 + firstWord.length).toBeGreaterThan(66)
      }
    })
  })
})
