// Dogfood-42 ruling 5 and R12: Claude's complete task-review brief has
// the read-only scope, the session reviewer's search guidance and denial
// rule. The Codex golden remains in review-tmpdir-briefs.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import { reviewerDenialRule } from "../../src/format/denials.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { pathCases, taskPathLocation } from "./task-review-path-fixtures.ts"
import { fresh, tree } from "./brief-fixtures.ts"

const expected = (task: string, paths: string) =>
  `You are the task reviewer: you \
review one task file before an implementer is given it.
${fresh}

## Where you read

The working directory is the repository's supervisor worktree, which you
read live, as it is now. Read only inside it and the include files listed
below, and nothing else.
Change nothing.
When this review began, tarlatan observed the worktree at
revision ${tree}, clean. It may have changed since.

## Task

${task}

## Include files

None.

## Owner's task rulings (not to be reopened)

None.

## Searching

Search the tree with \`rg\` through Bash. Read files with the Read tool
or \`cat\`; nothing in this session may write.

## If something is denied

${reviewerDenialRule}

${paths}

## Questions

1. Can the implementer carry the task out inside its sandbox, with every
   input inside the worktree? What can only the coordinator or the
   owner provide?
2. Is the task faithful to the documents it cites? Name contradictions
   and gaps.
3. For each fact in its tests table: does the counterexample separate
   the fact from its nearest weaker variant? Which facts are missing?
4. Which existing tests and gates will the change break that the task
   does not list?
5. What needs the owner's decision rather than a change to the text?

## Your reply

Answer the five questions, each finding citing the file and line it \
rests on. End your reply with exactly one fenced code
block tagged json that holds an array of findings. Each finding is an
object with "id", "severity", an optional "file" and "summary", and
every value is a non-empty string. For example:

\`\`\`json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "src/example.ts",
    "summary": "What is wrong, and why."
  }
]
\`\`\`

Each finding's "id" must be distinct from every other finding's id.
An empty array, [], means you request no changes.
A reply with more than one json block is not read.
`

describe("the Claude task review brief", () => {
  it.each(pathCases)(
    "equals the complete brief for $task",
    ({ task, paths }) => {
      expect(
        taskReviewBrief({
          ...taskPathLocation,
          client: Clients.Claude,
          task,
          includeCopies: [],
          headRevision: tree,
          worktree: new WorktreeClean(),
          rulings: [],
        }),
      ).toBe(expected(task, paths))
    },
  )
})
