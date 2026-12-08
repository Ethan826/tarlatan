// The task-review brief (dogfood-17 owner ruling 4): its own lead
// sentence, where the reviewer reads, the stop rule, the five questions,
// the task's text, each include copy's path as a JSON string, and the
// findings block format `review` ends with, which the review brief keeps
// byte for byte (brief.test.ts).
import { describe, expect, it } from "@effect/vitest"
import { WorktreeClean, WorktreeUncommitted } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { findingsBlockFormat } from "../../src/format/brief-instructions.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"

const head = Revision.make("a".repeat(40))

const brief = taskReviewBrief({
  task: "# Task\n\nAdd a greeting.\n\n",
  includeCopies: [
    "/state/task-review.op-1.include-1",
    "/state/task-review.op-1.include-2",
  ],
  headRevision: head,
  worktree: new WorktreeClean(),
  rulings: [],
})

describe("taskReviewBrief", () => {
  it("opens with its own lead sentence and says the session is fresh", () => {
    expect(
      brief.startsWith(
        "You are the task reviewer: you review one task file before an " +
          "implementer is given it.\n",
      ),
    ).toBe(true)
    expect(brief).toContain("You work in a fresh session")
  })

  // The owner's ruling R6 on review mx8eleha-9lq3ss, F2: the reviewer reads
  // the live worktree, and the revision and clean state are named as what
  // tarlatan observed when the review began, not as the checkout now.
  it(
    "restricts reading to the live worktree and the include files, and " +
      "carries the stop rule",
    () => {
      expect(brief).toContain(
        "## Where you read\n\nThe working directory is the repository's " +
          "supervisor worktree, which you\n" +
          "read live, as it is now. Read only inside it and the include " +
          "files " +
          "listed\n" +
          "below, and nothing else. Change nothing.\n",
      )
      expect(brief).toContain("quote the denial\nin your reply and stop.")
      expect(brief).not.toContain("uncommitted")
    },
  )

  it(
    "names the revision and the clean state as observed when the review " +
      "began",
    () => {
      expect(brief).toContain(
        `When this review began, tarlatan observed the worktree at\nrevision ` +
          `${head}, clean. It may have changed since.\n\n`,
      )
      expect(brief).not.toContain("supervisor worktree at\nrevision")
    },
  )

  it(
    "says a tool's failed temporary or cache write, with the command's " +
      "result printed, is not a denial (owner, 2026-12-03)",
    () => {
      // Since dogfood-26 (ruling 11) a denied read is routing, and a stop
      // is marked as an incomplete review.
      expect(brief).toContain(
        "## If something is denied\n\n" +
          "If a read is denied, that is routing, not a stop: read the same " +
          "file\n" +
          "with another command you are allowed, or with your file-reading " +
          "tool.\n" +
          "If the effect itself is denied (a path outside the working " +
          "directory,\n" +
          "a protected path, the purpose of a refused command), quote the " +
          "denial\n" +
          "in your reply and stop. Do not reach the same effect another " +
          "way.\n" +
          "A warning that a tool could not write a temporary or cache file, " +
          "when\n" +
          "the command still ran and printed its result, is not a denial: " +
          "note " +
          "it\n" +
          "in your reply and continue. If you stop before the review is " +
          "done,\n" +
          "write the line `Review incomplete: <reason>` on its own line, " +
          "outside\n" +
          "any fence or quote, directly before your final JSON block, so " +
          "the\n" +
          "review is not read as passing.\n\n## Questions",
      )
    },
  )

  it(
    "names HEAD plus uncommitted changes when the worktree held any (owner " +
      "ruling R4, F3)",
    () => {
      const dirty = taskReviewBrief({
        task: "Add a greeting.\n",
        includeCopies: [],
        headRevision: head,
        worktree: new WorktreeUncommitted({
          changesSha256: Sha256.make("d".repeat(64)),
        }),
        rulings: [],
      })
      expect(dirty).toContain(
        "When this review began, tarlatan observed the worktree at\n" +
          `revision ${head}, HEAD plus uncommitted changes. It may have ` +
          `changed since.`,
      )
    },
  )

  it("asks the five questions in order", () => {
    const at = (text: string) => brief.indexOf(text)
    const starts = [
      "1. Can the implementer",
      "2. Is the task faithful",
      "3. For each fact",
      "4. Which existing tests",
      "5. What needs",
    ]
    expect(starts.map(at).every((index) => index > 0)).toBe(true)
    expect([...starts.map(at)].sort((a, b) => a - b)).toEqual(starts.map(at))
  })

  it(
    "embeds the task with its trailing whitespace and names each include " +
      "copy as a JSON string",
    () => {
      expect(brief).toContain(
        "## Task\n\n# Task\n\nAdd a greeting.\n\n\n\n## Include files",
      )
      expect(brief).toContain(
        '- "/state/task-review.op-1.include-1"\n- ' +
          '"/state/task-review.op-1.include-2"',
      )
    },
  )

  it("says None. with no include, and (empty) for an empty task", () => {
    const bare = taskReviewBrief({
      task: "",
      includeCopies: [],
      headRevision: head,
      worktree: new WorktreeClean(),
      rulings: [],
    })
    expect(bare).toContain("## Task\n\n(empty)\n\n")
    expect(bare).toContain("## Include files\n\nNone.\n\n")
  })

  it("ends with the findings block format and one newline", () => {
    expect(brief.endsWith(`${findingsBlockFormat}\n`)).toBe(true)
  })
})
