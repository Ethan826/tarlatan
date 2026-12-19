// `task status` (dogfood-17 owner ruling 5) through the Program over the
// session harness: a usable review, an `Unclassified` one shown as not
// usable, an incomplete one with its process group, an earlier digest after
// the task was edited, another path with the same bytes, a report edited
// after it was recorded as an integrity failure, and a missing current file
// with its history. The text names each of them.

// `task status` (dogfood-17 owner ruling 5) through the Program over the
// session harness: a dangling task alias followed to the path its review
// recorded, a usable review, an `Unclassified` one shown as not usable, an
// incomplete one with its process group and start time, and the current
// digest first, then an earlier one after the task was edited, with another
// path of the same bytes.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { ProjectLogError, TaskReviewRecorded } from "../../src/domain/events.ts"
import {
  TaskFileAbsent,
  TaskFilePresent,
  TaskReviewDone,
  TaskReviewIncomplete,
} from "../../src/domain/task-status.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { fakePid, fakeStartedAt } from "../fixtures/clients/fake-client.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { reviewContext, reviewedTask } from "./task-review-fixtures.ts"
import { digestOf, statusOf, reviewsOf } from "./task-status-fixtures.ts"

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
      client: Clients.Codex,
      usable: true,
      findings: Option.some(0),
    })
    expect(second).toMatchObject({
      opId: unclassified.opId,
      client: Clients.Codex,
      usable: false,
      findings: Option.none(),
    })
    expect(
      Arr.every(reviewsOf(report), (review) =>
        Arr.every(review.files, (file) => file.intact),
      ),
    ).toBe(true)
    const text = renderTaskStatus(report)
    expect(text).toContain(
      `review ${clean.opId} codex Success usable findings 0`,
    )
    expect(text).toContain(
      `review ${unclassified.opId} codex Unclassified not usable findings none`,
    )
  })

const incompleteShown = (client: Client) => (harness: Harness) =>
  Effect.gen(function* () {
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(TaskReviewRecorded))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    harness.client.enqueue(
      client === Clients.Claude ? claudeReviewClean : codexReviewClean,
    )
    yield* Effect.exit(
      taskReview(reviewContext(harness), {
        taskFile: harness.taskFile,
        includes: [],
        client,
      }),
    )
    const report = yield* statusOf(harness)
    const shown = reviewsOf(report)
    expect(shown).toHaveLength(1)
    const incomplete = yield* Effect.fromOption(
      Option.filter(Arr.head(shown), Schema.is(TaskReviewIncomplete)),
    )
    expect(incomplete.client).toBe(client)
    expect(incomplete.group).toEqual(
      Option.some({
        pgid: fakePid,
        leaderStartedAt: Option.some(fakeStartedAt),
      }),
    )
    expect(renderTaskStatus(report)).toContain(
      `review ${incomplete.opId} ${client} incomplete ` +
        `group ${String(fakePid)} ` +
        `started ${fakeStartedAt}`,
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
    () => withHarness({}, incompleteShown(Clients.Codex)),
  )
  it.effect("shows an incomplete Claude review with its client", () =>
    withHarness({}, incompleteShown(Clients.Claude)),
  )
  it.effect(
    "shows the current digest first, then an earlier one, with a path of " +
      "the same bytes",
    () => withHarness({}, earlierAndSamePath),
  )
})
