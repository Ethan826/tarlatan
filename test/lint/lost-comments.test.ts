// Gate integrity for the lost-comments check (skill gate-integrity): it has
// to pass a tree that moved, rewrapped and relinked every comment, fail one
// that dropped a comment, and refuse a base with no TypeScript files.
// Mutants run by hand on 2026-12-04: without string skipping the kept case
// fails on the URL; without stripping link module paths it fails on the
// relinked line.
import { describe, expect, it } from "@effect/vitest"
import { spawnSync } from "node:child_process"

const fixtures = "lint-fixtures/comments"

const run = (old: string, current: string) =>
  spawnSync(
    "python3",
    [
      "tools/comments/lost_comments.py",
      `${fixtures}/${old}`,
      `${fixtures}/${current}`,
    ],
    { encoding: "utf8" },
  )

// Each test starts one python3 on a few small files; the budget only
// keeps a loaded machine from failing it, as in prose.test.ts.
const spawnMillis = 30_000

describe("lost-comments check", () => {
  it(
    "passes comments that were moved, rewrapped or relinked",
    () => {
      const result = run("old", "kept")
      expect(result.stdout).toContain("0 line(s) lost")
      expect(result.status).toBe(0)
    },
    spawnMillis,
  )

  it(
    "fails a dropped comment and names it",
    () => {
      const result = run("old", "lost")
      expect(result.stdout).toContain("whatever the line breaks")
      expect(result.status).toBe(1)
    },
    spawnMillis,
  )

  it(
    "refuses a base with no TypeScript files",
    () => {
      const result = run("empty", "kept")
      expect(result.stderr).toContain("no .ts files")
      expect(result.status).toBe(2)
    },
    spawnMillis,
  )
})
