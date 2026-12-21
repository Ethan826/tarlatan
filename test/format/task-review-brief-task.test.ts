// The task section of the task-review brief (dogfood-18a ruling 4): the
// task's text exactly as decoded, trailing whitespace and final newlines
// included, then the brief's blank line before the next heading; only a
// task of zero bytes shows `(empty)`.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import { WorktreeClean } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { taskPathLocation } from "./task-review-path-fixtures.ts"

const head = Revision.make("a".repeat(40))

/** The brief of a task review of `task` with no include. */
const briefOf = (task: string) =>
  taskReviewBrief({
    ...taskPathLocation,
    client: Clients.Codex,
    task,
    includeCopies: [],
    headRevision: head,
    worktree: new WorktreeClean(),
    rulings: [],
  })

describe("the task section of taskReviewBrief", () => {
  it("keeps trailing spaces and two final newlines byte for byte", () => {
    expect(briefOf("Add a greeting.  \n\n")).toContain(
      "## Task\n\nAdd a greeting.  \n\n\n\n## Include files",
    )
  })

  it("shows a task of only whitespace as that whitespace, not (empty)", () => {
    const bare = briefOf(" \n")
    expect(bare).toContain("## Task\n\n \n\n\n## Include files")
    expect(bare).not.toContain("(empty)")
  })

  it("shows a task of only a byte order mark as that mark, not (empty)", () => {
    const marked = briefOf("﻿")
    expect(marked).toContain("## Task\n\n﻿\n\n## Include files")
    expect(marked).not.toContain("(empty)")
  })

  it("shows (empty) for a task of zero bytes", () => {
    expect(briefOf("")).toContain("## Task\n\n(empty)\n\n## Include files")
  })
})
