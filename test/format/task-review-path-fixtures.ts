import { Option } from "effect"

export const taskPathLocation = {
  worktreeRoot: "/worktree",
  home: Option.some("/home/owner"),
}

const instruction =
  "For each path listed, say whether the implementer must read it or " +
  "change it. Either client may be drawn to implement, so treat a path " +
  "outside the worktree as one it cannot read, and a protected path as one " +
  "it cannot change. Each one it must use is a finding. A path cited only " +
  "as a source or for the record is not."

export const emptyPaths = `## Paths to check

Outside the worktree
none

With a protected name
none

${instruction}`

export const taskWithPaths =
  "Read ~/.claude/skills/effect-v4/SKILL.md and edit AGENTS.md."

export const populatedPaths = `## Paths to check

Outside the worktree
- ~/.claude/skills/effect-v4/SKILL.md

With a protected name
- AGENTS.md
- ~/.claude/skills/effect-v4/SKILL.md

${instruction}`

export const pathCases = [
  { task: "Add a greeting.", paths: emptyPaths },
  { task: taskWithPaths, paths: populatedPaths },
]
