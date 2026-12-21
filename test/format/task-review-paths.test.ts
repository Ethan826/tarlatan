import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { taskPathSection } from "../../src/format/task-review-path-section.ts"
import { classifyTaskPaths } from "../../src/format/task-review-paths.ts"
import {
  emptyPaths,
  populatedPaths,
  taskPathLocation,
} from "./task-review-path-fixtures.ts"

const scan = (task: string) => classifyTaskPaths([task], taskPathLocation)

describe("task review path candidates", () => {
  it("lists outside paths as written without line suffixes", () => {
    expect(
      scan(
        "~/.claude/skills/effect-v4/SKILL.md /Users/x/elsewhere/file.ts:12 " +
          "/worktree/src/a.ts",
      ).outside,
    ).toEqual([
      "/Users/x/elsewhere/file.ts",
      "~/.claude/skills/effect-v4/SKILL.md",
    ])
  })

  it("normalizes absolute paths and checks component boundaries", () => {
    expect(
      scan(
        "/worktree/../sibling/f /worktree/x/../../y /worktree-other/x " +
          "/worktree/x/../y /worktree /worktree//./missing/file",
      ).outside,
    ).toEqual([
      "/worktree-other/x",
      "/worktree/../sibling/f",
      "/worktree/x/../../y",
    ])
  })

  it("expands the supplied home and lists home paths when it is absent", () => {
    const task = ["~/a ~/../outside/f ~user/AGENTS.md ~"]
    expect(
      classifyTaskPaths(task, {
        worktreeRoot: "/worktree",
        home: Option.some("/worktree"),
      }),
    ).toEqual({ outside: ["~/../outside/f"], protected: [] })
    expect(
      classifyTaskPaths(task, {
        worktreeRoot: "/worktree",
        home: Option.none(),
      }),
    ).toEqual({ outside: ["~/../outside/f", "~/a"], protected: [] })
  })

  it("matches whole protected components ignoring letter case", () => {
    expect(
      scan(
        "AGENTS.md docs/AGENTS.md ./agents.md .claude/settings.json " +
          "/abs/.github/CLAUDE.md AGENTS.mdx src/agents/x.ts",
      ).protected,
    ).toEqual([
      "./agents.md",
      ".claude/settings.json",
      "/abs/.github/CLAUDE.md",
      "AGENTS.md",
      "docs/AGENTS.md",
    ])
  })

  it("finds Markdown paths and strips punctuation and line ranges", () => {
    expect(
      scan(
        "Read /a/prose.ts. `/b/code.ts:12-18` and\n" +
          "```text\n/c/fenced.ts;\n```\n" +
          "[link](/d/link.ts:), \"/e/quoted.ts\", '/f/single.ts', " +
          "</g/angle.ts> https://example.com/AGENTS.md file:///x " +
          "docs/AGENTS.md:42; [AGENTS.md]",
      ),
    ).toEqual({
      outside: [
        "/a/prose.ts",
        "/b/code.ts",
        "/c/fenced.ts",
        "/d/link.ts",
        "/e/quoted.ts",
        "/f/single.ts",
        "/g/angle.ts",
      ],
      protected: ["AGENTS.md", "docs/AGENTS.md"],
    })
  })

  it("sorts and deduplicates both lists across texts", () => {
    expect(
      classifyTaskPaths(
        ["~/z /z/AGENTS.md /a AGENTS.md", "/a ~/z /z/AGENTS.md AGENTS.md"],
        taskPathLocation,
      ),
    ).toEqual({
      outside: ["/a", "/z/AGENTS.md", "~/z"],
      protected: ["/z/AGENTS.md", "AGENTS.md"],
    })
  })

  it("renders the full instruction and exact lists, including none", () => {
    expect("## Paths to check\n\n" + taskPathSection(scan("No paths."))).toBe(
      emptyPaths,
    )
    expect(
      "## Paths to check\n\n" +
        taskPathSection(
          scan("~/.claude/skills/effect-v4/SKILL.md AGENTS.md AGENTS.md"),
        ),
    ).toBe(populatedPaths)
  })
})
