// Dogfood-33 ruling 5: exact Codex session and task-review brief goldens.
// Both keep the TMPDIR exception, denial rule, process-listing and
// here-document guidance (R1, R6). The task review alone qualifies
// "Change nothing" and gains Paths to check (dogfood-47).
// Claude's session review keeps its bytes (brief-review.test.ts).
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import { reviewBrief } from "../../src/format/brief.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import {
  emptyPaths,
  pathCases,
  taskPathLocation,
} from "./task-review-path-fixtures.ts"
import { base, fresh, reviewInput, tree } from "./brief-fixtures.ts"

/**
 * The findings block format both briefs end with, after their own lead
 * sentence on the same line, written out: the example's fence, then the
 * reply's closing sentences and the brief's final newline (check C1).
 */
const findingsFormat = `End your reply with exactly one fenced code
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

/** The findings request every review brief ends with, written out. */
const reply = `## Your reply

Review the changes against the task. ${findingsFormat}`

/** The sentence after the rulings, one line (dogfood-6b ruling 7). */
const settle =
  "A ruling settles its point. A finding that contradicts a ruling must " +
  "cite the ruling's id and say why the ruling does not cover the case, " +
  "or be left out."

/** The Codex reviewer's rule (ruling 5), written out. */
const codexRule = `\
If a read is denied, that is routing, not a stop: read the same file
with another command you are allowed, or with your file-reading tool.
If the effect itself is denied (a path outside the working directory,
a protected path, the purpose of a refused command), quote the denial
in your reply and stop. Do not reach the same effect another way.
A task fact you cannot verify with the commands you are allowed is
not a reason to stop: name it in your reply (as a finding if it
matters), and continue.
Put temporary files and caches under \`$TMPDIR\`; if a write you make
anywhere else is refused, that is a denial. A write refused under
\`$TMPDIR\` is not expected: it is a denial too, not a reason to write
elsewhere.
Process listing (\`ps\`, \`pgrep\`, \`top\`) is not available in the
sandbox, so run each check in the foreground, bounded where you can
(for example \`timeout 600 <command>\`), and read its output; never
start a check in the background to watch it. In a \`sh\` or \`bash\`
script, write a here-document's input to a file under \`$TMPDIR\`
instead (zsh's here-documents work). If a check cannot finish or
cannot run for one of these reasons, or a command fails because a
tool it runs was refused a write, a process list or a system service
outside \`$TMPDIR\` (a cache, a shim, a token, \`ps\`), that is not a
denial and not a reason to stop: report that check as not runnable in
the sandbox, with the error, and continue the review; the owner's
check runs the full suite.
Diagnostics from git, \`python3\`, \`xcrun\`, \`xcodebuild\` or another
Xcode tool, such as a cache file it could not create or a cache or
fs-event warning, are harmless when the command succeeds, and are not
a denial.
A denied effect of your own (a write you aim outside \`$TMPDIR\`, or at
a protected path) still stops the review, as above. If you
stop before the review is done, write the line
\`Review incomplete: <reason>\` on its own line, outside any fence or
quote, directly before your final JSON block, so the
review is not read as passing.`

/** The Codex session review brief for `reviewInput`, written out. */
const codexReview = `You are the reviewer for one task in this repository.
${fresh}

You review tree ${tree}, a snapshot of the working directory, against
base revision ${base}. The working directory holds that tree. Do not
change anything in it.

## Coverage

The tree covers tracked files and untracked files that git does not
ignore. It does not cover ignored files, empty directories, anything
outside the working directory, or the git directory.

## Task

Add a greeting.

## Owner rulings

None.

${settle}

## Changed paths

From \`git diff-tree -r --name-status\` between the base revision and the
tree, each path as a JSON string:

- M "src/a b.ts"
- R100 "old" -> "new\\nline"

## Handoff from the previous step

Added greet().

## If something is denied

Your commands run in a sandbox. You may read the working directory and
the git directories, but not Codex's home. You may also create, write
and read temporary files under \`$TMPDIR\`; nothing else is writable,
and there is no network.
${codexRule}

${reply}`

/** The task review brief for a clean worktree and no includes. */
const taskReview = (head: string, task: string, paths: string) =>
  `You are the task reviewer: you \
review one task file before an implementer is given it.
${fresh}

## Where you read

The working directory is the repository's supervisor worktree, which you
read live, as it is now. Read only inside it and the include files listed
below, and nothing else. The one exception is \`$TMPDIR\`: you may
create, write and read temporary files there, and write nowhere else.
Change nothing else.
When this review began, tarlatan observed the worktree at
revision ${head}, clean. It may have changed since.

## Task

${task}

## Include files

None.

## Owner's task rulings (not to be reopened)

None.

## If something is denied

${codexRule}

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
rests on. ${findingsFormat}`

describe("the Codex session review brief (ruling 5)", () => {
  const brief = reviewBrief({ ...reviewInput, client: Clients.Codex })

  it("equals its full expected text", () => {
    expect(brief).toBe(codexReview)
  })

  it("keeps no trace of the old exception", () => {
    expect(brief).not.toContain("A warning that a tool could not write")
    expect(brief).not.toContain("is not a denial: note it")
  })

  it("differs from Claude's in the denial section alone", () => {
    const claude = reviewBrief(reviewInput)
    const [claudeBefore = ""] = claude.split("## If something is denied")
    const [codexBefore = ""] = brief.split("## If something is denied")
    expect(codexBefore).toBe(claudeBefore)
    expect(claude.endsWith(reply)).toBe(true)
    expect(claude).toContain("A warning that a tool could not write")
    expect(claude).not.toContain("$TMPDIR")
  })
})

describe("the task review brief (ruling 5)", () => {
  const briefOf = (task: string) =>
    taskReviewBrief({
      ...taskPathLocation,
      client: Clients.Codex,
      task,
      includeCopies: [],
      headRevision: tree,
      worktree: new WorktreeClean(),
      rulings: [],
    })
  const brief = briefOf("Add a greeting.")

  it.each(pathCases)(
    "equals its full expected text for $task",
    ({ task, paths }) => {
      expect(briefOf(task)).toBe(taskReview(tree, task, paths))
      expect(
        brief.endsWith("A reply with more than one json block is not read.\n"),
      ).toBe(true)
    },
  )

  it("allows $TMPDIR only and qualifies Change nothing", () => {
    expect(brief).toContain("Change nothing else.")
    expect(brief).not.toContain("Change nothing.")
    expect(brief).not.toContain("A warning that a tool could not write")
  })

  it("keeps the paths between the stop rule and questions", () => {
    expect(brief).toContain(
      `review is not read as passing.\n\n${emptyPaths}\n\n## Questions`,
    )
  })
})
