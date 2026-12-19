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
import { denialsWithoutTests } from "./codex-denials-goldens.ts"
import {
  claudeWithoutTests,
  claudeWithTests,
  codexWithoutTests,
  codexWithTests,
  correctInput,
  correctOpening,
  implementInput,
  implementOpening,
  tests,
} from "./editing-brief-goldens.ts"

describe("a Codex editor's brief", () => {
  it("takes Codex's sections in implement", () => {
    const text = implementBrief({ ...implementInput, client: Clients.Codex })
    expect(text).toContain(
      `## What to do\n\n${codexWhatToDoWithTests(
        implementInstruction,
        implementInput.checkCommands,
        undefined,
      )}`,
    )
    expect(text).toContain(`## Searching\n\n${codexEditingSearch}`)
    expect(text.split("\n\n## Denials\n\n")[1]).toBe(`${denialsWithoutTests}\n`)
    expect(text).toBe(codexWithoutTests(implementOpening))
    expect(text).not.toContain("tl-test")
    expect(text).not.toContain("Bash")
  })

  it("takes Codex's sections in correct", () => {
    const text = correctBrief({ ...correctInput, client: Clients.Codex })
    expect(text.split("\n\n## Denials\n\n")[1]).toBe(`${denialsWithoutTests}\n`)
    expect(text).toBe(codexWithoutTests(correctOpening))
    expect(text).not.toContain("tl-test")
    expect(text).toContain(`## Searching\n\n${codexEditingSearch}`)
    expect(text).not.toContain("Bash")
  })

  it("keeps both Codex goldens with test commands", () => {
    expect(
      implementBrief({ ...implementInput, client: Clients.Codex, tests }),
    ).toBe(codexWithTests(implementOpening))
    expect(
      correctBrief({ ...correctInput, client: Clients.Codex, tests }),
    ).toBe(codexWithTests(correctOpening))
  })

  it("keeps Claude's bytes with no client or Claude", () => {
    expect(implementBrief({ ...implementInput, client: Clients.Claude })).toBe(
      implementBrief(implementInput),
    )
    expect(correctBrief({ ...correctInput, client: Clients.Claude })).toBe(
      correctBrief(correctInput),
    )
  })

  it("keeps both Claude goldens without test commands", () => {
    expect(implementBrief({ ...implementInput, client: Clients.Claude })).toBe(
      claudeWithoutTests(implementOpening),
    )
    expect(correctBrief({ ...correctInput, client: Clients.Claude })).toBe(
      claudeWithoutTests(correctOpening),
    )
  })

  it("keeps both Claude goldens with test commands", () => {
    expect(
      implementBrief({ ...implementInput, client: Clients.Claude, tests }),
    ).toBe(claudeWithTests(implementOpening))
    expect(
      correctBrief({ ...correctInput, client: Clients.Claude, tests }),
    ).toBe(claudeWithTests(correctOpening))
  })
})
