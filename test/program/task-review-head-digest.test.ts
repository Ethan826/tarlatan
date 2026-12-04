// `task review` of a worktree with uncommitted changes records HEAD plus the
// digest of the changes.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  TaskReviewIntended,
  type ReviewedWorktree,
  WorktreeClean,
  WorktreeUncommitted,
} from "../../src/domain/events.ts"
import { TaskFilePresent } from "../../src/domain/task-status.ts"
import { taskStatus } from "../../src/features/task-review.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { realUncommitted, reviewedTask } from "./task-review-fixtures.ts"

/**
 * The digest a reading records for uncommitted changes, or none for a clean
 * worktree.
 */
const changesDigest = (reading: ReviewedWorktree) =>
  Schema.is(WorktreeUncommitted)(reading)
    ? Option.some(reading.changesSha256)
    : Option.none()

/**
 * Owner ruling R4, F3, over a real worktree: clean, it reads as clean; a
 * tracked edit, an untracked file and that file edited each read as HEAD
 * plus uncommitted changes with a digest of their own. A review of the
 * last records that digest beside HEAD, its brief says "HEAD plus
 * uncommitted changes", and `task status` shows both. A review that
 * recorded HEAD alone, or a digest of the tracked diff alone, fails here.
 */
const dirtyWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const { path } = harness.worktree
    expect(yield* realUncommitted(harness.worktree, harness.base)).toEqual(
      new WorktreeClean(),
    )
    writeFileSync(`${path}/greeting.txt`, "Hello, world.\n")
    const edited = changesDigest(
      yield* realUncommitted(harness.worktree, harness.base),
    )
    writeFileSync(`${path}/notes.txt`, "One.\n")
    const untracked = changesDigest(
      yield* realUncommitted(harness.worktree, harness.base),
    )
    writeFileSync(`${path}/notes.txt`, "Two.\n")
    const untrackedEdited = changesDigest(
      yield* realUncommitted(harness.worktree, harness.base),
    )
    const digests = Arr.getSomes([edited, untracked, untrackedEdited])
    expect(Arr.length(Arr.dedupe(digests))).toBe(3)
    yield* reviewedTask(
      harness,
      codexReviewClean,
      harness.taskFile,
      [],
      realUncommitted,
    )
    const events = yield* eventsOf(harness)
    const intended = yield* Effect.fromOption(
      Arr.findFirst(events, Schema.is(TaskReviewIntended)),
    )
    expect(intended.headRevision).toBe(harness.base)
    expect(changesDigest(intended.worktree)).toEqual(untrackedEdited)
    expect(readFileSync(intended.brief.path, "utf8")).toContain(
      `revision ${harness.base}, HEAD plus uncommitted changes.`,
    )
    const report = taskStatus(
      events,
      intended.taskPath,
      new TaskFilePresent({ sha256: intended.taskSha256 }),
      () => true,
    )
    expect(renderTaskStatus(report)).toContain(
      `head ${harness.base} plus uncommitted changes ` +
        `${Option.getOrElse(untrackedEdited, () => "")}`,
    )
  })

describe("task review of a worktree with uncommitted changes", () => {
  it.effect(
    "records HEAD plus the digest of its uncommitted changes",
    () => withHarness({ repository: true }, dirtyWorktree),
    repositoryHarnessMillis,
  )
})
