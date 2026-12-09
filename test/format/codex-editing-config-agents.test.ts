// `.agents` in the Codex editing profile (dogfood-30 ruling 1): with
// `.agents` absent from the start tree the profile still marks the
// top-level name read-only under `:workspace_roots`, right after
// `.codex`; a nested `Sub/.Agents` in the start tree gets its own exact
// entry, matched without letter case, and a near miss `sub/.agentsx` gets
// none. Counterexamples: the top-level entry only; nested names matched
// with case.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { codexEditingConfig } from "../../src/format/codex-editing-config.ts"
import { identity } from "./claude-settings-fixtures.ts"

const input = {
  identity,
  codexHome: "/state/codex-home/codex",
  tmpDir: "/state/scratch/launch-1",
  startTree: [],
}

/** The rendered profile's lines for `startTree`; empty when refused. */
const linesFor = (startTree: ReadonlyArray<string>) =>
  Result.match(codexEditingConfig({ ...input, startTree }), {
    onSuccess: (text) => text.split("\n"),
    onFailure: () => [],
  })

/** The lines of the `:workspace_roots` table, in order. */
const workspaceRoots = (lines: ReadonlyArray<string>) => {
  const header = '[permissions.tl.filesystem.":workspace_roots"]'
  const start = lines.indexOf(header) + 1
  const end = lines.indexOf("", start)
  return lines.slice(start, end)
}

describe("the Codex editing profile and .agents", () => {
  it("marks the top-level .agents read-only, right after .codex", () => {
    const roots = workspaceRoots(linesFor([]))
    expect(roots).toContain('".agents" = "read"')
    expect(roots.indexOf('".agents" = "read"')).toBe(
      roots.indexOf('".codex" = "read"') + 1,
    )
  })

  it("lists a nested .agents in any case and passes over a near miss", () => {
    const roots = workspaceRoots(
      linesFor([
        "Sub",
        "Sub/.Agents",
        "Sub/.Agents/x",
        "sub",
        "sub/.agentsx",
        "sub/.agentsx/y",
      ]),
    )
    expect(roots).toContain('"Sub/.Agents" = "read"')
    expect(roots.join("\n")).not.toContain("agentsx")
    expect(roots.join("\n")).not.toContain("Sub/.Agents/x")
  })

  it("lists a nested sub/.agents by its exact path", () => {
    const roots = workspaceRoots(linesFor(["sub", "sub/.agents"]))
    expect(roots).toContain('"sub/.agents" = "read"')
  })
})
