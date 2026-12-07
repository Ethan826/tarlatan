// The implement and correct briefs for a Codex editor (Codex editing
// design, "Commands without an allow-list" and "`tl-test` under Codex"):
// with `client: codex` the "What to do" section takes Codex's check
// commands sentence and test paragraphs, "Searching" names the shell, and
// "Denials" is the sandbox rule; with no client, or Claude, the bytes are
// Claude's as before. Counterexample: a Codex brief that tells the agent to
// use the Bash tool.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import {
  codexEditingSearch,
  codexWhatToDoWithTests,
  implementInstruction,
} from "../../src/format/brief-instructions.ts"
import { codexDenialsRule } from "../../src/format/denials.ts"
import { treeA } from "../features/session-fixtures.ts"

const checkCommands = ["bun run check"]
const implementInput = { task: "Add a greeting.\n", rulings: [], checkCommands }
const correctInput = {
  ...implementInput,
  findingsFile: "F1: fix it.\n",
  priorHandoff: "Done.\n",
  tree: treeA,
}

describe("a Codex editor's brief", () => {
  it("takes Codex's sections in implement", () => {
    const text = implementBrief({ ...implementInput, client: Clients.Codex })
    expect(text).toContain(
      `## What to do\n\n${codexWhatToDoWithTests(
        implementInstruction,
        checkCommands,
        undefined,
      )}`,
    )
    expect(text).toContain(`## Searching\n\n${codexEditingSearch}`)
    expect(text).toContain(`## Denials\n\n${codexDenialsRule}`)
    expect(text).not.toContain("Bash")
  })

  it("takes Codex's sections in correct", () => {
    const text = correctBrief({ ...correctInput, client: Clients.Codex })
    expect(text).toContain(`## Denials\n\n${codexDenialsRule}`)
    expect(text).toContain(`## Searching\n\n${codexEditingSearch}`)
    expect(text).not.toContain("Bash")
  })

  it("keeps Claude's bytes with no client or Claude", () => {
    expect(implementBrief({ ...implementInput, client: Clients.Claude })).toBe(
      implementBrief(implementInput),
    )
    expect(correctBrief({ ...correctInput, client: Clients.Claude })).toBe(
      correctBrief(correctInput),
    )
  })
})
