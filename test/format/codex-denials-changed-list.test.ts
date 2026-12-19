// Codex's real briefs follow a changed canonical list (dogfood-30 ruling 1;
// review mxfc2cmj-24nyxp, F1): this file replaces Domain's
// `protected-names.ts` with its real module whose `protectedNames` has one
// name added at the end, so every module that reads the list, Format's
// editor texts (which pass it to `codexDenialsRuleFor`, dogfood-43b) and
// both brief renderers among them, sees the changed list. Then Codex's
// implement and correct briefs, rendered by `implementBrief` and
// `correctBrief` themselves, must name the added name last in their
// "Denials" section. Counterexample: a hand-written name list in
// `codexDenialsRuleFor`, which would leave both briefs without the name.
import { describe, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { Clients } from "../../src/domain/clients.ts"
import { protectedNames } from "../../src/domain/protected-names.ts"
import type * as ProtectedNamesModule from "../../src/domain/protected-names.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import { treeA } from "../features/session-fixtures.ts"

/** The name the changed list adds, after `.gitmodules`. */
const addedName = vi.hoisted(() => "extra.md")

vi.mock("../../src/domain/protected-names.ts", (importOriginal) =>
  importOriginal<typeof ProtectedNamesModule>().then((module) => ({
    ...module,
    protectedNames: [...module.protectedNames, addedName],
  })),
)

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

/** The text on one line, its line breaks read as spaces. */
const flat = (text: string) => text.replaceAll("\n", " ")

/** The body of the brief's "Denials" section, up to the next heading. */
const denialsOf = (brief: string) =>
  flat(brief.split("## Denials\n\n")[1]?.split("\n## ")[0] ?? "")

describe("Codex's briefs with a changed protected-name list", () => {
  it("reads the changed list", () => {
    expect(protectedNames.at(-1)).toBe(addedName)
  })

  it.each([
    ["implement", implementBrief({ ...implementInput, client: Clients.Codex })],
    ["correct", correctBrief({ ...correctInput, client: Clients.Codex })],
  ])("names the added name last in the %s brief's Denials", (_role, brief) => {
    const denials = denialsOf(brief)
    expect(denials).toContain("`.gitattributes`, `.gitmodules` or `extra.md`,")
    expect(denials).toContain("`.codex`, `.agents`, `.mcp.json`,")
  })
})
