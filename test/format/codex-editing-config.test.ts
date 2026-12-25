// The Codex editing profile's `config.toml` (Codex editing design, "The
// named profile"; probe E2's file, `run2.sh`; `TMPPREFIX` since dogfood-52
// ruling 1): pinned byte for byte for a
// start tree with nested protected names; the same inputs give the same
// bytes; nested protected paths come from the start tree, matched without
// letter case, each listed once and none repeating a top-level name;
// `ProfilePathUnsafe` for an unplain bound path, an unplain nested path or
// a temporary directory overlapping the worktree, a git directory or the
// Codex home, compared without letter case.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { codexEditingConfig } from "../../src/format/codex-editing-config.ts"
import { ProfilePathUnsafe } from "../../src/format/claude-settings.ts"
import { commonDir, gitDir, identity } from "./claude-settings-fixtures.ts"

const codexHome = "/state/codex-home/codex"
const tmpDir = "/state/scratch/launch-1"

/** A start tree with nested protected names, a near miss and plain files. */
const startTree = [
  "AGENTS.md",
  "README.md",
  "src",
  "src/a.ts",
  "sub",
  "sub/AGENTS.md",
  "pkg/.claude",
  "pkg/.claude/settings.json",
  "docs/agents.md",
  "docs/AGENTS.md.bak",
  "lib/.Gitattributes",
]

const input = { identity, codexHome, tmpDir, startTree }

/** The rendered bytes, or the failure's tag and path. */
const rendered = (given: typeof input) =>
  Result.match(codexEditingConfig(given), {
    onSuccess: (text) => text,
    onFailure: (refused) => `ProfilePathUnsafe: ${refused.path}`,
  })

describe("codexEditingConfig", () => {
  it("is exactly the named profile for the fixture", () => {
    expect(rendered(input)).toBe(
      [
        'default_permissions = "tl"',
        "",
        "[shell_environment_policy.set]",
        'TMPDIR = "/state/scratch/launch-1"',
        'TMP = "/state/scratch/launch-1"',
        'TEMP = "/state/scratch/launch-1"',
        'TMPPREFIX = "/state/scratch/launch-1/zsh"',
        "",
        "[permissions.tl.filesystem]",
        '":root" = "read"',
        '"/state/codex-home/codex" = "deny"',
        '"/state/scratch/launch-1" = "write"',
        "",
        '[permissions.tl.filesystem.":workspace_roots"]',
        '"." = "write"',
        '"CLAUDE.md" = "read"',
        '"CLAUDE.local.md" = "read"',
        '"AGENTS.md" = "read"',
        '".claude" = "read"',
        '".codex" = "read"',
        '".agents" = "read"',
        '".mcp.json" = "read"',
        '".gitattributes" = "read"',
        '".gitmodules" = "read"',
        '"docs/agents.md" = "read"',
        '"lib/.Gitattributes" = "read"',
        '"pkg/.claude" = "read"',
        '"sub/AGENTS.md" = "read"',
        "",
        "[permissions.tl.network]",
        "enabled = false",
        "",
      ].join("\n"),
    )
  })

  it("gives the same bytes for the same inputs, in any tree order", () => {
    expect(rendered({ ...input, startTree: [...startTree].reverse() })).toBe(
      rendered(input),
    )
  })

  it("lists each nested path once, whatever the tree repeats", () => {
    const text = rendered({
      ...input,
      startTree: ["sub/AGENTS.md", "sub/AGENTS.md", "AGENTS.md"],
    })
    expect(text.split('"sub/AGENTS.md" = "read"').length).toBe(2)
    expect(text.split('"AGENTS.md" = "read"').length).toBe(2)
  })

  it("has no entry for a protected file absent from the start tree", () => {
    expect(rendered(input)).not.toContain("pkg/AGENTS.md")
  })

  it("lists an empty tree's nine top-level names alone", () => {
    const text = rendered({ ...input, startTree: [] })
    expect(text.match(/= "read"/g)?.length).toBe(10)
  })

  it.each([
    ["the worktree", { ...input, identity: { ...identity, path: "rel/wt" } }],
    ["the git dir", { ...input, identity: { ...identity, gitDir: "/a b" } }],
    ["the Codex home", { ...input, codexHome: "/state/codex home" }],
    ["the temporary directory", { ...input, tmpDir: "/tmp/x/../y" }],
  ])("refuses an unplain path: %s", (_name, given) => {
    expect(rendered(given)).toMatch(/^ProfilePathUnsafe: /)
  })

  it.each([
    "sub dir/AGENTS.md",
    "sub/*/AGENTS.md",
    'sub/"/AGENTS.md',
    "sub\n/AGENTS.md",
    "sub/x\u0007/.claude",
    "sub/[a]/CLAUDE.md",
  ])("refuses a nested protected path that is not plain: %j", (path) => {
    expect(
      Result.match(codexEditingConfig({ ...input, startTree: [path] }), {
        onSuccess: () => undefined,
        onFailure: (refused) => refused,
      }),
    ).toEqual(new ProfilePathUnsafe({ path }))
  })

  it("does not refuse an unplain path that is no protected name", () => {
    expect(
      Result.isSuccess(
        codexEditingConfig({ ...input, startTree: ["docs/a b.md"] }),
      ),
    ).toBe(true)
  })

  it.each([
    ["holding the common git directory", "/owner"],
    ["inside the common git directory", `${commonDir}/tmp`],
    ["holding the worktree's git directory", "/owner/.git/worktrees"],
    ["inside the worktree's git directory", `${gitDir}/x`],
    ["holding the Codex home", "/state/codex-home"],
    ["inside the Codex home", `${codexHome}/tmp`],
    ["inside the Codex home in another case", "/state/CODEX-HOME/codex/t"],
    ["holding the worktree", "/state/tarlatan_t-1"],
    ["inside the worktree", `${identity.path}/tmp`],
  ])("refuses a temporary directory %s", (_name, path) => {
    expect(rendered({ ...input, tmpDir: path })).toBe(
      `ProfilePathUnsafe: ${path}`,
    )
  })
})
