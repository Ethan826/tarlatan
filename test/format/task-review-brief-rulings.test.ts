// The task-review brief's task rulings and include label (dogfood-18
// owner ruling 3; Pinnule item 20): after "Include files" and before "If
// something is denied", the rulings in force, each with its id, the digest it
// was made
// at, its settled ids and its full text, under a heading saying they are
// the owner's and not to be reopened, or `None.`; the include files are
// labeled as the drafter's material, to check rather than to trust.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { TaskRulingAdded, WorktreeClean } from "../../src/domain/events.ts"
import { Revision, TaskRulingId } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { emptyPaths, taskPathLocation } from "./task-review-path-fixtures.ts"

const head = Revision.make("a".repeat(40))
const earlier = Sha256.make("b".repeat(64))
const current = Sha256.make("c".repeat(64))

const t2 = new TaskRulingAdded({
  rulingId: TaskRulingId.make("T2"),
  taskPath: "/owner/task.md",
  taskSha256: earlier,
  text: "The README pass is the coordinator's.\nDo not ask for it.",
  supersedes: Option.some(TaskRulingId.make("T1")),
  settles: ["op-1:F2", "op-1:R2:F1"],
})

const t3 = new TaskRulingAdded({
  rulingId: TaskRulingId.make("T3"),
  taskPath: "/owner/task.md",
  taskSha256: current,
  text: "Keep the split for later.",
  supersedes: Option.none(),
  settles: [],
})

const briefWith = (
  rulings: ReadonlyArray<TaskRulingAdded>,
  includeCopies: ReadonlyArray<string> = [],
) =>
  taskReviewBrief({
    ...taskPathLocation,
    client: Clients.Codex,
    task: "Add a greeting.\n",
    includeCopies,
    headRevision: head,
    worktree: new WorktreeClean(),
    rulings,
  })

/** The heading of the rulings section, saying they are not to be reopened. */
const heading = "## Owner's task rulings (not to be reopened)"

/** The rulings section for T2 and T3, written out here, up to the denial
 * section after it. */
const rulingsSection =
  `${heading}\n\n` +
  "These rulings are the owner's, made on this task file. Each settles its\n" +
  "point: do not reopen it, and do not report again a finding it settles.\n\n" +
  `T2, made at digest ${earlier}, settles "op-1:F2", "op-1:R2:F1":\n` +
  "The README pass is the coordinator's.\nDo not ask for it.\n\n" +
  `T3, made at digest ${current}, settles none:\n` +
  "Keep the split for later.\n\n## If something is denied\n\n"

describe("the task-review brief's task rulings", () => {
  it(
    "lists the rulings in force after Include files and before If something " +
      "is denied, each with its digest, settled ids and text",
    () => {
      expect(briefWith([t2, t3])).toContain(
        `## Include files\n\nNone.\n\n${rulingsSection}`,
      )
    },
  )

  it(
    "says None. under the heading, which still says not to reopen them, " +
      "when no ruling is in force",
    () => {
      expect(briefWith([])).toContain(
        `## Include files\n\nNone.\n\n${heading}\n\nNone.\n\n## If something ` +
          `is denied\n\n`,
      )
    },
  )

  it(
    "keeps the task directly before Include files and the stop rule " +
      "directly before the paths to check and then the questions",
    () => {
      const brief = briefWith([t2])
      expect(brief).toContain(
        "## Task\n\nAdd a greeting.\n\n\n## Include files",
      )
      expect(brief).toContain(
        `review is not read as passing.\n\n${emptyPaths}\n\n## Questions\n\n` +
          "1. Can the implementer",
      )
      expect(brief).toContain(
        "5. What needs the owner's decision rather than a change to the " +
          "text?\n\n## Your reply",
      )
    },
  )

  it(
    "labels the include files as the drafter's material, to check rather " +
      "than to trust",
    () => {
      expect(briefWith([], ["/state/task-review.op-1.include-1"])).toContain(
        "## Include files\n\nThese files are the drafter's material: check " +
          "what they say rather than\n" +
          "trust it. Each include file, by the path of its copy, as a JSON " +
          "string:\n\n" +
          '- "/state/task-review.op-1.include-1"\n\n',
      )
    },
  )
})
