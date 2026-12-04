// The task review across letter case: paths that differ only in case share one
// history; `withoutBrief` and `briefFits` bound the brief.
import { describe, it, expect } from "@effect/vitest"
import { Sha256 } from "../../src/domain/session.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import {
  type TaskDigestReviews,
  TaskFilePresent,
} from "../../src/domain/task-status.ts"
import { Array as Arr } from "effect"
import { taskStatus } from "../../src/features/task-review.ts"
import { withoutBrief, briefFits } from "../../src/features/task-review-log.ts"
import { TaskReviewIntended, WorktreeClean } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { Clients } from "../../src/domain/clients.ts"

/**
 * A task review's intent of `taskPath` whose copy had digest `sha256`, as
 * operation `opId`.
 */
const intentOf = (opId: string, taskPath: string, sha256: Sha256) =>
  new TaskReviewIntended({
    opId: OpId.make(opId),
    taskPath,
    taskCopy: `/state/task-review.${opId}.task.md`,
    taskSha256: sha256,
    includes: [],
    headRevision: Revision.make("b".repeat(40)),
    worktree: new WorktreeClean(),
    client: Clients.Codex,
    brief: {
      path: `/state/task-review.${opId}.brief.md`,
      sha256: Sha256.make("c".repeat(64)),
    },
  })

describe("task review history across letter case (owner ruling R4, F1)", () => {
  const lower = Sha256.make("1".repeat(64))
  const upper = Sha256.make("2".repeat(64))
  const events = [
    intentOf("op-lower", "/volume/task.md", lower),
    intentOf("op-upper", "/volume/TASK.md", upper),
  ]
  const opsOf = (digest: TaskDigestReviews) =>
    Arr.map(digest.reviews, (review) => review.opId)

  it(
    "shares one history between two files whose paths differ only in " +
      "case, as on a case-sensitive volume",
    () => {
      const report = taskStatus(
        events,
        "/volume/task.md",
        new TaskFilePresent({ sha256: lower }),
        () => true,
      )
      expect(
        Arr.map(report.digests, (digest) => [
          digest.sha256,
          digest.current,
          opsOf(digest),
        ]),
      ).toEqual([
        [lower, true, ["op-lower"]],
        [upper, false, ["op-upper"]],
      ])
      expect(Arr.flatMap(report.digests, (digest) => digest.samePaths)).toEqual(
        [],
      )
      const other = taskStatus(
        events,
        "/volume/TASK.md",
        new TaskFilePresent({ sha256: upper }),
        () => true,
      )
      expect(Arr.map(other.digests, opsOf)).toEqual([
        ["op-upper"],
        ["op-lower"],
      ])
    },
  )

  it("keeps a path differing in more than case apart", () => {
    const report = taskStatus(
      events,
      "/volume/task2.md",
      new TaskFilePresent({ sha256: lower }),
      () => true,
    )
    expect(Arr.map(report.digests, opsOf)).toEqual([[]])
    expect(Arr.flatMap(report.digests, (digest) => digest.samePaths)).toEqual([
      "/volume/task.md",
    ])
  })
})

describe("withoutBrief (owner ruling R4, F2)", () => {
  it(
    "names the brief's copy in place of every occurrence and keeps the " +
      "rest",
    () => {
      expect(
        withoutBrief(
          "codex exec BRIEF and BRIEF: E2BIG",
          "BRIEF",
          "/state/$&.brief.md",
        ),
      ).toBe(
        "codex exec <brief: /state/$&.brief.md> and <brief: " +
          "/state/$&.brief.md>: E2BIG",
      )
    },
  )
})

describe("briefFits", () => {
  it(
    "fits up to 131071 bytes, one argument less its terminating NUL, and " +
      "no more",
    () => {
      expect(maxBriefBytes).toBe(131_071)
      expect(briefFits(131_071)).toBe(true)
      expect(briefFits(131_072)).toBe(false)
    },
  )
})
