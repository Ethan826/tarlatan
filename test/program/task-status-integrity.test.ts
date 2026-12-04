// `task status` integrity: a report or draft edited, removed or replaced by a
// FIFO after its record shows as changed, a missing task file as absent, and
// task paths that differ in letter case only share one history.
// Split from task-status.test.ts; its full header is in
// task-status-reviews.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import { realpathSync, rmSync, writeFileSync } from "node:fs"
import {
  TaskFileAbsent,
  TaskReviewDone,
  type TaskStatusReport,
} from "../../src/domain/task-status.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { reviewedTask } from "./task-review-fixtures.ts"
import { digestOf, statusOf, reviewsOf } from "./task-status-fixtures.ts"

const editedReport = (harness: Harness) =>
  Effect.gen(function* () {
    const recorded = yield* reviewedTask(harness, codexReviewClean)
    writeFileSync(recorded.files.raw.path, "edited\n")
    const report = yield* statusOf(harness)
    const done = yield* Effect.fromOption(
      Option.filter(Arr.head(reviewsOf(report)), Schema.is(TaskReviewDone)),
    )
    expect(Arr.filter(done.files, (file) => !file.intact)).toEqual([
      { path: recorded.files.raw.path, intact: false },
    ])
    expect(renderTaskStatus(report)).toContain(
      `file ${recorded.files.raw.path} changed or missing`,
    )
  })

/** Every file of every review in `report` that is not intact. */
const failedFilesOf = (report: TaskStatusReport) =>
  Arr.flatMap(reviewsOf(report), (review) =>
    Arr.filter(review.files, (file) => !file.intact),
  )

/**
 * Correction 2, finding F5: the findings draft is among a review's files,
 * judged by the digest its publication recorded. A draft edited after the
 * record, and then one removed, is an integrity failure; a record that
 * left the draft out shows every file intact.
 */
const editedDraft = (harness: Harness) =>
  Effect.gen(function* () {
    const recorded = yield* reviewedTask(harness, codexReviewClean)
    const draft = yield* Effect.fromOption(recorded.files.draft)
    expect(draft.path).toBe(
      `${harness.dir}/task-review.${recorded.opId}.findings-draft.md`,
    )
    const failures = Effect.map(statusOf(harness), failedFilesOf)
    expect(yield* failures).toEqual([])
    writeFileSync(draft.path, "edited\n")
    expect(yield* failures).toEqual([{ path: draft.path, intact: false }])
    expect(renderTaskStatus(yield* statusOf(harness))).toContain(
      `file ${draft.path} changed or missing`,
    )
    rmSync(draft.path, { recursive: false, force: false })
    expect(yield* failures).toEqual([{ path: draft.path, intact: false }])
  })

/**
 * Correction 3, finding F2: a recorded handoff and draft each replaced by
 * a FIFO. `task status` returns at once, with both shown as changed, and
 * never opens either FIFO for a blocking read (a blocking read would hang
 * the test past its timeout).
 */
const fifoReplacement = (harness: Harness) =>
  Effect.gen(function* () {
    const recorded = yield* reviewedTask(harness, codexReviewClean)
    const draft = yield* Effect.fromOption(recorded.files.draft)
    const replaced = [recorded.files.handoff.path, draft.path]
    for (const path of replaced) {
      rmSync(path, { recursive: false, force: false })
      expect(
        spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" }).status,
      ).toBe(0)
    }
    const failures = failedFilesOf(yield* statusOf(harness))
    expect(failures).toEqual(
      Arr.map(replaced, (path) => ({ path, intact: false })),
    )
  })

/**
 * Correction 3, finding F1: a review recorded under one spelling of the
 * task path is the history of every spelling that differs in letter case
 * only, and is not shown as another path with the same bytes. The
 * history is looked up by the folded path, so this holds on a
 * case-sensitive file system as well; the file itself is present only
 * where the file system folds case.
 */
const otherCaseSpelling = (harness: Harness) =>
  Effect.gen(function* () {
    const recorded = yield* reviewedTask(harness, codexReviewClean)
    const shouted = `${realpathSync(harness.dir)}/TASK.MD`
    for (const spelling of [harness.taskFile, shouted]) {
      const report = yield* statusOf(harness, spelling)
      expect(Arr.map(reviewsOf(report), (review) => review.opId)).toEqual([
        recorded.opId,
      ])
      expect(Arr.flatMap(report.digests, (digest) => digest.samePaths)).toEqual(
        [],
      )
    }
  })

const missingCurrent = (harness: Harness) =>
  Effect.gen(function* () {
    const before = digestOf(harness.taskFile)
    const recorded = yield* reviewedTask(harness, codexReviewClean)
    rmSync(harness.taskFile, { recursive: false, force: false })
    const report = yield* statusOf(harness)
    expect(report.taskPath).toBe(`${realpathSync(harness.dir)}/task.md`)
    expect(report.now).toEqual(new TaskFileAbsent())
    expect(
      Arr.map(report.digests, (digest) => [digest.sha256, digest.current]),
    ).toEqual([[before, false]])
    expect(Arr.map(reviewsOf(report), (review) => review.opId)).toEqual([
      recorded.opId,
    ])
    expect(renderTaskStatus(report)).toContain("now: absent")
  })

describe("task status", () => {
  it.effect(
    "shows a report edited after its record as an integrity failure",
    () => withHarness({}, editedReport),
  )
  it.effect(
    "shows a findings draft edited or removed after its record as an " +
      "integrity failure",
    () => withHarness({}, editedDraft),
  )
  it.effect("shows a missing task file as absent, with its history", () =>
    withHarness({}, missingCurrent),
  )
  it.effect(
    "shows a recorded handoff and draft replaced by FIFOs as changed, " +
      "without blocking",
    () => withHarness({}, fifoReplacement),
  )
  it.effect(
    "shows one history for task paths that differ in letter case only",
    () => withHarness({}, otherCaseSpelling),
  )
})
