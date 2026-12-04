// The `.agents/skills` link: it must point at the vendored skills directory,
// and the check must fail for a missing, wrong or broken link.
import { describe, it, expect } from "@effect/vitest"
import { mkdirSync } from "node:fs"
import { Effect } from "effect"
import {
  type Arrangement,
  agentsMade,
  linkName,
  linkedTo,
  verdictInCheckout,
} from "./vendored-skills-link-fixtures.ts"

describe("the .agents/skills link", () => {
  it.effect.each<{
    readonly mutant: string
    readonly arrange: Arrangement
    readonly verdict: string
  }>([
    {
      mutant: "no .agents directory",
      arrange: () => undefined,
      verdict: "absent",
    },
    { mutant: "no skills entry", arrange: agentsMade, verdict: "absent" },
    {
      mutant: "a directory in its place",
      arrange: (root) => {
        agentsMade(root)
        mkdirSync(`${root}/.agents/${linkName}`)
      },
      verdict: "not a link",
    },
    {
      mutant: "an absolute link",
      arrange: linkedTo((root) => `${root}/.claude/skills`),
      verdict: "absolute",
    },
    {
      mutant: "a link elsewhere",
      arrange: linkedTo(() => "../skills"),
      verdict: "points to ../skills",
    },
    {
      mutant: "a link with a trailing slash",
      arrange: linkedTo(() => "../.claude/skills/"),
      verdict: "points to ../.claude/skills/",
    },
  ])("fails the mutant on disk: $mutant", ({ arrange, verdict }) =>
    Effect.map(verdictInCheckout(arrange), (found) => {
      expect(found).toBe(verdict)
    }),
  )
})
