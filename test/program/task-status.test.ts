// `task status` (dogfood-17 owner ruling 5) through the Program over the
// session harness: a usable review, an `Unclassified` one shown as not
// usable, an incomplete one with its process group, an earlier digest after
// the task was edited, another path with the same bytes, a report edited
// after it was recorded as an integrity failure, and a missing current file
// with its history. The text names each of them.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import {
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { ProjectLogError, TaskReviewRecorded } from "../../src/domain/events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  TaskFileAbsent,
  TaskFilePresent,
  TaskReviewDone,
  TaskReviewIncomplete,
  type TaskStatusReport,
} from "../../src/domain/task-review.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { taskStatusOf } from "../../src/program/task-status.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { fakePid, fakeStartedAt } from "../fixtures/clients/fake-client.ts"
import { type Harness, withHarness } from "./session-harness.ts"
import { reviewedTask, statusContext } from "./task-review-fixtures.ts"

/** The digest of `path`'s bytes now. */
const digestOf = (path: string) => Sha256.make(sha256Of(readFileSync(path)))

/** `task status` of the harness's task file. */
const statusOf = (harness: Harness, taskFile: string = harness.taskFile) =>
  taskStatusOf(statusContext(harness), taskFile)

/** The reviews shown under each digest, in order. */
const reviewsOf = (report: TaskStatusReport) =>
  Arr.flatMap(report.digests, (digest) => digest.reviews)

const usableAndNot = (harness: Harness) =>
  Effect.gen(function* () {
    const clean = yield* reviewedTask(harness, codexReviewClean)
    const unclassified = yield* reviewedTask(
      harness,
      codexReview("No block.\n"),
    )
    const report = yield* statusOf(harness)
    expect(report.taskPath).toBe(realpathSync(harness.taskFile))
    expect(report.now).toEqual(
      new TaskFilePresent({ sha256: digestOf(harness.taskFile) }),
    )
    expect(
      Arr.map(report.digests, (digest) => [digest.sha256, digest.current]),
    ).toEqual([[digestOf(harness.taskFile), true]])
    const [first, second] = reviewsOf(report)
    expect([
      Schema.is(TaskReviewDone)(first),
      Schema.is(TaskReviewDone)(second),
    ]).toEqual([true, true])
    expect(first).toMatchObject({
      opId: clean.opId,
      usable: true,
      findings: Option.some(0),
    })
    expect(second).toMatchObject({
      opId: unclassified.opId,
      usable: false,
      findings: Option.none(),
    })
    expect(
      Arr.every(reviewsOf(report), (review) =>
        Arr.every(review.files, (file) => file.intact),
      ),
    ).toBe(true)
    const text = renderTaskStatus(report)
    expect(text).toContain(`review ${clean.opId} Success usable findings 0`)
    expect(text).toContain(
      `review ${unclassified.opId} Unclassified not usable findings none`,
    )
  })

const incompleteShown = (harness: Harness) =>
  Effect.gen(function* () {
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(TaskReviewRecorded))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    yield* Effect.exit(reviewedTask(harness, codexReviewClean))
    const report = yield* statusOf(harness)
    const shown = reviewsOf(report)
    expect(shown).toHaveLength(1)
    const incomplete = yield* Effect.fromOption(
      Option.filter(Arr.head(shown), Schema.is(TaskReviewIncomplete)),
    )
    expect(incomplete.group).toEqual(
      Option.some({
        pgid: fakePid,
        leaderStartedAt: Option.some(fakeStartedAt),
      }),
    )
    expect(renderTaskStatus(report)).toContain(
      `review ${incomplete.opId} incomplete group ${String(fakePid)} started ${fakeStartedAt}`,
    )
  })

const earlierAndSamePath = (harness: Harness) =>
  Effect.gen(function* () {
    const before = digestOf(harness.taskFile)
    const first = yield* reviewedTask(harness, codexReviewClean)
    const twin = `${harness.dir}/twin.md`
    writeFileSync(twin, readFileSync(harness.taskFile))
    yield* reviewedTask(harness, codexReviewClean, twin)
    writeFileSync(harness.taskFile, "Add a greeting, and a farewell.\n")
    const second = yield* reviewedTask(harness, codexReviewClean)
    const report = yield* statusOf(harness)
    expect(
      Arr.map(report.digests, (digest) => [digest.sha256, digest.current]),
    ).toEqual([
      [digestOf(harness.taskFile), true],
      [before, false],
    ])
    expect(
      Arr.map(report.digests, (digest) =>
        Arr.map(digest.reviews, (review) => review.opId),
      ),
    ).toEqual([[second.opId], [first.opId]])
    expect(Arr.map(report.digests, (digest) => digest.samePaths)).toEqual([
      [],
      [realpathSync(twin)],
    ])
    const text = renderTaskStatus(report)
    expect(text).toContain(`digest ${before} earlier`)
    expect(text).toContain(`same bytes: ${realpathSync(twin)}`)
  })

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

/**
 * A task reviewed through a link, whose target is then deleted
 * (correction 1, finding F4): the review recorded the target's resolved
 * path, and `task status` of the now dangling link follows its text to
 * that path and shows the history, with the file absent.
 */
const danglingAlias = (harness: Harness) =>
  Effect.gen(function* () {
    const alias = `${harness.dir}/alias.md`
    symlinkSync(harness.taskFile, alias)
    const before = digestOf(harness.taskFile)
    const recorded = yield* reviewedTask(harness, codexReviewClean, alias)
    const target = realpathSync(harness.taskFile)
    rmSync(harness.taskFile, { recursive: false, force: false })
    const report = yield* statusOf(harness, alias)
    expect(report.taskPath).toBe(target)
    expect(report.now).toEqual(new TaskFileAbsent())
    expect(
      Arr.map(report.digests, (digest) => [digest.sha256, digest.current]),
    ).toEqual([[before, false]])
    expect(Arr.map(reviewsOf(report), (review) => review.opId)).toEqual([
      recorded.opId,
    ])
  })

describe("task status", () => {
  it.effect(
    "follows a dangling task alias to the path its review recorded",
    () => withHarness({}, danglingAlias),
  )
  it.effect("shows a usable review and an Unclassified one as not usable", () =>
    withHarness({}, usableAndNot),
  )
  it.effect(
    "shows an incomplete review with its process group and start time",
    () => withHarness({}, incompleteShown),
  )
  it.effect(
    "shows the current digest first, then an earlier one, with a path of the same bytes",
    () => withHarness({}, earlierAndSamePath),
  )
  it.effect(
    "shows a report edited after its record as an integrity failure",
    () => withHarness({}, editedReport),
  )
  it.effect(
    "shows a findings draft edited or removed after its record as an integrity failure",
    () => withHarness({}, editedDraft),
  )
  it.effect("shows a missing task file as absent, with its history", () =>
    withHarness({}, missingCurrent),
  )
  it.effect(
    "shows a recorded handoff and draft replaced by FIFOs as changed, without blocking",
    () => withHarness({}, fifoReplacement),
  )
  it.effect(
    "shows one history for task paths that differ in letter case only",
    () => withHarness({}, otherCaseSpelling),
  )
})
