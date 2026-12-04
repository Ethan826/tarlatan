// The manifest of a worktree's uncommitted changes (dogfood-18a ruling 1):
// one JSON object holding the tracked diff's SHA-256, never its text, and
// each untracked path with its description, in the order given.
import { describe, expect, it } from "@effect/vitest"
import { uncommittedManifest } from "../../src/format/uncommitted-manifest.ts"

describe("uncommittedManifest", () => {
  it(
    "holds the diff's digest and each untracked path with its description, " +
      "in order",
    () => {
      const digest = "a".repeat(64)
      expect(
        uncommittedManifest(digest, [
          { path: "b.txt", content: "other" },
          { path: "a\nb.txt", content: "link 0" },
        ]),
      ).toBe(
        `{"diffSha256":"${digest}",` +
          `"untracked":[["b.txt","other"],["a\\nb.txt","link 0"]]}`,
      )
    },
  )

  it("holds an empty list when nothing is untracked", () => {
    expect(uncommittedManifest("b".repeat(64), [])).toBe(
      `{"diffSha256":"${"b".repeat(64)}","untracked":[]}`,
    )
  })
})
