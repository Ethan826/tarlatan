// The end-of-step check (Codex editing design, "Protected names at any
// depth"; owner, D2 and D3 of 2026-12-07): every changed path any of whose
// components equals a protected name, compared without letter case, makes
// an editing attempt `ProtectedPathChanged`, for either client; deleted
// paths of any name are listed, not refused. The distinguishing examples
// of the design's adversarial review are each a case here.
import { describe, expect, it } from "@effect/vitest"
import {
  type PathChange,
  type PathChangeStatus,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import {
  ChangesRequested,
  MaxTurns,
  ProtectedPathChanged,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  checkedEditingOutcome,
  ignoredProtectedChanged,
  deletedPaths,
  needsProtectedCheck,
  protectedPathsChanged,
  uncheckedOutcome,
} from "../../src/features/protected-paths.ts"
import { usable } from "../../src/features/step-outcome.ts"

const change = (
  path: string,
  status: PathChangeStatus = PathChangeStatuses.Added,
): PathChange => ({ path, status })

describe("protectedPathsChanged", () => {
  it("finds a new nested AGENTS.md the profile had no entry for", () => {
    expect(protectedPathsChanged([change("pkg/AGENTS.md")])).toEqual([
      "pkg/AGENTS.md",
    ])
  })

  it("compares whole components, not substrings", () => {
    expect(
      protectedPathsChanged([
        change("docs/AGENTS.md.bak"),
        change("docs/agents-guide.md"),
        change("src/claude.ts"),
        change(".claudex/settings.json"),
        change("x/.claude/y"),
      ]),
    ).toEqual(["x/.claude/y"])
  })

  it("ignores letter case", () => {
    expect(
      protectedPathsChanged([
        change("Sub/agents.md"),
        change("src/agentsmd.ts"),
        change("a/.Claude/skills/s/SKILL.md"),
      ]),
    ).toEqual(["Sub/agents.md", "a/.Claude/skills/s/SKILL.md"])
  })

  it.each([
    "CLAUDE.md",
    "CLAUDE.local.md",
    "AGENTS.md",
    ".claude/settings.json",
    ".codex/config.toml",
    "deep/er/.mcp.json",
    "a/.gitattributes",
    "b/.gitmodules",
  ])("finds %s", (path) => {
    expect(protectedPathsChanged([change(path)])).toEqual([path])
  })

  it.each(Object.values(PathChangeStatuses))(
    "finds a protected path whatever its change: %s",
    (status) => {
      expect(protectedPathsChanged([change("AGENTS.md", status)])).toEqual([
        "AGENTS.md",
      ])
    },
  )

  it("finds a rename away from a protected name by its deleted path", () => {
    expect(
      protectedPathsChanged([
        change("AGENTS.md", PathChangeStatuses.Deleted),
        change("x.md", PathChangeStatuses.Added),
      ]),
    ).toEqual(["AGENTS.md"])
  })

  it("is empty for changes outside every protected name", () => {
    expect(protectedPathsChanged([change("src/a.ts")])).toEqual([])
    expect(protectedPathsChanged([])).toEqual([])
  })
})

describe("deletedPaths (D3)", () => {
  it("lists every deleted path of any name, in order", () => {
    expect(
      deletedPaths([
        change("src/old.txt", PathChangeStatuses.Deleted),
        change("src/new.txt", PathChangeStatuses.Added),
        change("AGENTS.md", PathChangeStatuses.Deleted),
        change("src/a.ts", PathChangeStatuses.Modified),
      ]),
    ).toEqual(["src/old.txt", "AGENTS.md"])
  })
})

describe("checkedEditingOutcome", () => {
  const nested = [change("pkg/AGENTS.md")]

  it("makes a clean implement or correct unusable on a protected path", () => {
    const implemented = checkedEditingOutcome(new Success(), nested, [])
    expect(implemented).toEqual(
      new ProtectedPathChanged({ paths: ["pkg/AGENTS.md"] }),
    )
    expect(usable(Roles.Implementer, implemented)).toBe(false)
    expect(usable(Roles.Corrector, implemented)).toBe(false)
  })

  it("keeps a clean outcome when no protected path changed", () => {
    expect(
      checkedEditingOutcome(
        new Success(),
        [change("src/old.txt", PathChangeStatuses.Deleted)],
        [],
      ),
    ).toEqual(new Success())
  })

  it("adds the ignored protected paths after the tracked ones, once", () => {
    expect(
      checkedEditingOutcome(new Success(), nested, [
        "pkg/AGENTS.md",
        "out/.claude/x",
      ]),
    ).toEqual(
      new ProtectedPathChanged({ paths: ["pkg/AGENTS.md", "out/.claude/x"] }),
    )
    expect(checkedEditingOutcome(new Success(), [], ["out/CLAUDE.md"])).toEqual(
      new ProtectedPathChanged({ paths: ["out/CLAUDE.md"] }),
    )
  })

  it.each([
    new RateLimited({ windows: [] }),
    new MaxTurns(),
    new Unclassified(),
    new ChangesRequested(),
  ])("keeps the client's verdict first: %o", (outcome) => {
    expect(checkedEditingOutcome(outcome, nested, ["x/AGENTS.md"])).toEqual(
      outcome,
    )
  })
})

describe("ignoredProtectedChanged", () => {
  const entry = (path: string, digest: string) => ({ path, digest })

  it("names a protected path added, changed or removed, in order", () => {
    expect(
      ignoredProtectedChanged(
        [
          entry("a/AGENTS.md", "file 1"),
          entry("b/.Claude/s", "file 2"),
          entry("c/CLAUDE.md", "file 3"),
        ],
        [
          entry("c/CLAUDE.md", "link 3"),
          entry("a/AGENTS.md", "file 1"),
          entry("d/.mcp.json", "file 4"),
        ],
      ),
    ).toEqual(["b/.Claude/s", "c/CLAUDE.md", "d/.mcp.json"])
  })

  it("passes over unchanged entries and unprotected paths", () => {
    expect(
      ignoredProtectedChanged(
        [entry("a/AGENTS.md", "file 1"), entry("a/AGENTS.md.bak", "file 1")],
        [entry("a/AGENTS.md", "file 1"), entry("a/AGENTS.md.bak", "file 2")],
      ),
    ).toEqual([])
  })
})

describe("needsProtectedCheck", () => {
  it("judges a clean implement or correct, never a review", () => {
    expect(needsProtectedCheck(Roles.Implementer, new Success())).toBe(true)
    expect(needsProtectedCheck(Roles.Corrector, new Success())).toBe(true)
    expect(needsProtectedCheck(Roles.Reviewer, new Success())).toBe(false)
  })

  it("leaves an editing attempt the client already judged alone", () => {
    expect(
      needsProtectedCheck(Roles.Implementer, new RateLimited({ windows: [] })),
    ).toBe(false)
    expect(needsProtectedCheck(Roles.Corrector, new Unclassified())).toBe(false)
  })

  it("makes an attempt it could not judge unusable", () => {
    expect(usable(Roles.Implementer, uncheckedOutcome)).toBe(false)
  })
})
