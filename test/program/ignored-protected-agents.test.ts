// The ignored entries' real listing and `.agents` (dogfood-30 ruling 1;
// review finding R1 of 2026-12-08): `git ls-files` over the protected
// names' pathspecs, built from `protectedNames`, finds an ignored
// untracked `Sub/.Agents/x` in any letter case and not an ignored
// `x/.agentsx/y`. Counterexamples: pathspecs from a separate list; an
// unfiltered listing.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { ignoredProtectedWith } from "../../src/program/ignored-protected.ts"
import { cleanRun, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import { written } from "./protected-agents-fixtures.ts"

const listsIgnoredAgents = (_dir: string, owner: string) =>
  Effect.gen(function* () {
    written(owner, ".gitignore", "Sub/\nx/\nkept/\n")
    written(owner, "Sub/.Agents/x", "Ignored skill.\n")
    written(owner, "x/.agentsx/y", "Near miss.\n")
    written(owner, "x/agents/y", "Near miss.\n")
    written(owner, "kept/plain.txt", "Unprotected.\n")
    const entries = yield* ignoredProtectedWith(cleanRun, owner)
    expect(entries.map((entry) => entry.path)).toEqual(["Sub/.Agents/x"])
    expect(
      entries.every((entry) => /^file [0-9a-f]{64}$/.test(entry.digest)),
    ).toBe(true)
  })

describe("the ignored protected listing and .agents", () => {
  it.effect(
    "finds an ignored Sub/.Agents/x and not x/.agentsx/y",
    () => withRepo(listsIgnoredAgents),
    repositoryMillis,
  )
})
