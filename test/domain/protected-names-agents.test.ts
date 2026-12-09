// `.agents` is a protected name (dogfood-30; GitHub #4): Codex loads a
// repository's skills from `.agents/skills`, so the directory joins
// `protectedNames` right after `.codex`, matched as a whole component in
// any letter case at any depth (dogfood-11 owner ruling R1), and joins the
// directory set Claude's rule builder reads. Counterexamples: a prefix
// match, a case-sensitive match, the top level only, the name added in
// another case or position.
import { describe, expect, it } from "@effect/vitest"
import {
  hasProtectedComponent,
  isProtectedName,
  protectedDirectoryNames,
  protectedNames,
} from "../../src/domain/protected-names.ts"

describe("isProtectedName and .agents", () => {
  it.each([".agents", ".AGENTS", ".Agents"])("holds for %s", (name) => {
    expect(isProtectedName(name)).toBe(true)
  })

  it.each([
    ".agentsx",
    "x.agents",
    "agents",
    ".agent",
    ".agents/skills",
    "sub/.agents",
  ])("does not hold for %j", (name) => {
    expect(isProtectedName(name)).toBe(false)
  })
})

describe("hasProtectedComponent and .agents", () => {
  it.each(["sub/.agents/y", ".agents/skills/x/SKILL.md", "Sub/.Agents/y"])(
    "holds for %s",
    (path) => {
      expect(hasProtectedComponent(path)).toBe(true)
    },
  )

  it.each(["x/.agentsx/y", "x/x.agents/y", "agents/y", "x/.agent"])(
    "does not hold for %s",
    (path) => {
      expect(hasProtectedComponent(path)).toBe(false)
    },
  )
})

describe("the protected names' list and directory set", () => {
  it("holds .agents spelled so, once, right after .codex", () => {
    const codexAt = protectedNames.indexOf(".codex")
    expect(protectedNames.slice(codexAt, codexAt + 2)).toEqual([
      ".codex",
      ".agents",
    ])
    expect(
      protectedNames.filter((name) => name.toLowerCase() === ".agents"),
    ).toEqual([".agents"])
  })

  it("names the three directories, each from the list", () => {
    expect(protectedDirectoryNames).toEqual([".claude", ".codex", ".agents"])
    expect(
      protectedDirectoryNames.every((name) => protectedNames.includes(name)),
    ).toBe(true)
  })
})
