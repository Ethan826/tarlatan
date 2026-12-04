// What a task review decides (dogfood-17 owner rulings 2, 3 and 5), as
// pure functions: findings are present exactly when the outcome is usable
// for a reviewer and the block decoded, so a rate-limited review, which no
// Codex run is classified as today, carries none even with a valid block,
// and `Success` carries an empty list; a brief fits one argument up to
// 131071 bytes; the task review events of a log are read in order. Task
// history folds letter case on every volume (owner ruling R4, F1), and a
// printed failure names the brief's copy in place of the brief (F2).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  MalformedFindings,
  NoFindingsBlock,
} from "../../src/domain/findings.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { TaskReview } from "../../src/domain/session.ts"
import {
  allowed,
  Allowed,
  Refusal,
  Refused,
} from "../../src/features/command-rules.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  codex,
  failure,
  implemented,
  implementing,
  quota,
} from "./command-fixtures.ts"
import {
  ChangesRequested,
  Crashed,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { TaskReviewIntended, WorktreeClean } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  maxBriefBytes,
  type TaskDigestReviews,
  TaskFilePresent,
} from "../../src/domain/task-review.ts"
import {
  briefFits,
  recordedFindings,
  taskStatus,
  withoutBrief,
} from "../../src/features/task-review.ts"

const finding = {
  id: "F1",
  severity: "major",
  file: Option.none(),
  summary: "Missing a fact.",
}

describe("recordedFindings", () => {
  it("is absent for a rate-limited, crashed or unclassified review, even with a valid block", () => {
    const decoded = Option.some(Result.succeed([finding]))
    expect(recordedFindings(new RateLimited({ windows: [] }), decoded)).toEqual(
      Option.none(),
    )
    expect(
      recordedFindings(new Crashed({ signal: "SIGKILL" }), decoded),
    ).toEqual(Option.none())
    expect(recordedFindings(new Unclassified(), decoded)).toEqual(Option.none())
  })

  it("is an empty list for Success and the findings for ChangesRequested, never none in their place", () => {
    expect(
      recordedFindings(new Success(), Option.some(Result.succeed([]))),
    ).toEqual(Option.some([]))
    expect(
      recordedFindings(
        new ChangesRequested(),
        Option.some(Result.succeed([finding])),
      ),
    ).toEqual(Option.some([finding]))
  })

  it("is absent when no block decoded", () => {
    expect(recordedFindings(new Success(), Option.none())).toEqual(
      Option.none(),
    )
    expect(
      recordedFindings(
        new Success(),
        Option.some(Result.fail(new NoFindingsBlock())),
      ),
    ).toEqual(Option.none())
    expect(
      recordedFindings(
        new ChangesRequested(),
        Option.some(Result.fail(new MalformedFindings({ reason: "x" }))),
      ),
    ).toEqual(Option.none())
  })
})

describe("the TaskReview rules", () => {
  const stateOf = (log: Parameters<typeof foldSession>[0]) =>
    foldSession(log).state
  const tagsOf = (verdict: Allowed | Refused) =>
    Schema.is(Refused)(verdict)
      ? Arr.map(verdict.reasons, (reason) =>
          memberName(Refusal.members, reason),
        )
      : []

  it("allows a task review in any state, never through the waiver step, even under Codex's quota hold", () => {
    expect(allowed(new TaskReview(), stateOf([]), codex)).toEqual(
      new Allowed({ waiverStep: false }),
    )
    expect(allowed(new TaskReview(), stateOf(implemented), codex)).toEqual(
      new Allowed({ waiverStep: false }),
    )
    expect(
      allowed(new TaskReview(), stateOf(implementing), {
        ...codex,
        holds: [quota(Clients.Codex)],
      }),
    ).toEqual(new Allowed({ waiverStep: false }))
  })

  it("refuses without the lock, with the worktree check failing, a pin mismatch or a non-quota hold", () => {
    expect(
      tagsOf(
        allowed(new TaskReview(), stateOf([]), { ...codex, lockHeld: false }),
      ),
    ).toEqual(["LockNotHeld"])
    expect(
      tagsOf(
        allowed(new TaskReview(), stateOf([]), {
          ...codex,
          worktreeCheckPassed: false,
        }),
      ),
    ).toEqual(["WorktreeCheckFailed"])
    expect(
      tagsOf(
        allowed(new TaskReview(), stateOf([]), { ...codex, pinMatches: false }),
      ),
    ).toEqual(["PinMismatch"])
    expect(
      tagsOf(
        allowed(new TaskReview(), stateOf([]), { ...codex, holds: [failure] }),
      ),
    ).toEqual(["HeldBy"])
  })
})

/** A task review's intent of `taskPath` whose copy had digest `sha256`, as operation `opId`. */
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

  it("shares one history between two files whose paths differ only in case, as on a case-sensitive volume", () => {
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
    expect(Arr.map(other.digests, opsOf)).toEqual([["op-upper"], ["op-lower"]])
  })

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
  it("names the brief's copy in place of every occurrence and keeps the rest", () => {
    expect(
      withoutBrief(
        "codex exec BRIEF and BRIEF: E2BIG",
        "BRIEF",
        "/state/$&.brief.md",
      ),
    ).toBe(
      "codex exec <brief: /state/$&.brief.md> and <brief: /state/$&.brief.md>: E2BIG",
    )
  })
})

describe("briefFits", () => {
  it("fits up to 131071 bytes, one argument less its terminating NUL, and no more", () => {
    expect(maxBriefBytes).toBe(131_071)
    expect(briefFits(131_071)).toBe(true)
    expect(briefFits(131_072)).toBe(false)
  })
})
