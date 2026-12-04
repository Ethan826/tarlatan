// The task's exact text in a task review's brief, through the Program
// (dogfood-18a ruling 4): trailing whitespace and a lone byte order mark
// reach the published brief, which is the launched argument and whose
// recorded digest is the SHA-256 of its bytes; and the 131071-byte limit
// is measured on the brief with the whitespace kept, in bytes. A task file
// whose own bytes exceed the limit cannot fit any brief and is refused on
// the size fstat reports, before any byte is read (the owner's ruling R6).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { TextDecoder, TextEncoder } from "node:util"
import { TaskReviewIntended, WorktreeClean } from "../../src/domain/events.ts"
import {
  maxBriefBytes,
  TaskReviewBriefTooLarge,
} from "../../src/domain/task-review.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { FileNotUtf8 } from "../../src/program/session-errors.ts"
import {
  productionTaskReviewWith,
  type TaskReviewContext,
  taskReview,
} from "../../src/program/task-review.ts"
import {
  type InspectPath,
  inspectPath,
  inspectPathWith,
} from "../../src/runtime/file-presence.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { eventsOf, type Harness, withHarness } from "./session-harness.ts"
import { failsWith } from "./session-steps.ts"
import {
  refusedBefore,
  reviewContext,
  reviewedTask,
} from "./task-review-fixtures.ts"

const encoder = new TextEncoder()

/** A strict decoder that keeps a leading byte order mark, so the test sees every byte as text. */
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** Reviews the harness's task file written as `bytes`; the published brief's bytes, checked against the record and the launch. */
const reviewedWith = (harness: Harness, bytes: Uint8Array) =>
  Effect.gen(function* () {
    writeFileSync(harness.taskFile, bytes)
    yield* reviewedTask(harness, codexReviewClean)
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    const published = readFileSync(intended.brief.path)
    expect(intended.brief.sha256).toBe(sha256Of(published))
    expect(Arr.last(harness.client.launches[0]?.argv ?? [])).toEqual(
      Option.some(decoder.decode(published)),
    )
    return published
  })

const trailingWhitespaceKept = (harness: Harness) =>
  Effect.gen(function* () {
    const published = yield* reviewedWith(
      harness,
      encoder.encode("Add a greeting.  \n\n"),
    )
    expect(decoder.decode(published)).toContain(
      "## Task\n\nAdd a greeting.  \n\n\n\n## Include files",
    )
  })

const byteOrderMarkKept = (harness: Harness) =>
  Effect.gen(function* () {
    const published = decoder.decode(
      yield* reviewedWith(harness, Uint8Array.from([0xef, 0xbb, 0xbf])),
    )
    expect(published).toContain("## Task\n\n﻿\n\n## Include files")
    expect(published).not.toContain("(empty)")
  })

describe("the task's text in a task review's brief", () => {
  it.effect(
    "keeps trailing whitespace, in the brief published and launched",
    () => withHarness({}, trailingWhitespaceKept),
  )
  it.effect("keeps a task of only a byte order mark", () =>
    withHarness({}, byteOrderMarkKept),
  )
})

/** The task's text before its padding: 40,000 euro signs, 120,000 bytes but 40,000 characters. */
const multibyte = `${"€".repeat(40_000)}\n`

/** A task of {@link multibyte} and `spaces` trailing spaces. */
const paddedTask = (spaces: number) => `${multibyte}${" ".repeat(spaces)}`

/**
 * The UTF-8 length of the brief the harness's review builds for `task`:
 * the harness's log holds no task ruling, so the brief lists none
 * (dogfood-18 owner ruling 3).
 */
const briefBytes = (harness: Harness, task: string) =>
  encoder.encode(
    taskReviewBrief({
      task,
      includeCopies: [],
      headRevision: harness.base,
      worktree: new WorktreeClean(),
      rulings: [],
    }),
  ).byteLength

/** The trailing spaces that make the brief exactly 131071 bytes. */
const spacesToLimit = (harness: Harness) =>
  131_071 - briefBytes(harness, paddedTask(0))

const atLimitReviewed = (harness: Harness) =>
  Effect.gen(function* () {
    const task = paddedTask(spacesToLimit(harness))
    expect(briefBytes(harness, task)).toBe(131_071)
    const published = yield* reviewedWith(harness, encoder.encode(task))
    expect(published.byteLength).toBe(131_071)
  })

const pastLimitRefused = (harness: Harness) =>
  Effect.suspend(() => {
    const task = paddedTask(spacesToLimit(harness) + 1)
    expect(briefBytes(harness, task)).toBe(131_072)
    expect(briefBytes(harness, task.trimEnd())).toBeLessThan(131_071)
    writeFileSync(harness.taskFile, task)
    const tooLarge = (error: unknown) =>
      Schema.is(TaskReviewBriefTooLarge)(error) &&
      error.bytes === 131_072 &&
      error.limit === 131_071
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      tooLarge,
    )
  })

describe("the brief's limit with the task's trailing whitespace kept", () => {
  it.effect("reviews a task whose brief is exactly 131071 bytes", () =>
    withHarness({}, atLimitReviewed),
  )
  it.effect(
    "refuses a task whose trailing whitespace makes the brief 131072 bytes",
    () => withHarness({}, pastLimitRefused),
  )
})

/** A task of `length` bytes of 0xFF, which no UTF-8 decoder accepts, so a refusal other than `FileNotUtf8` shows it was never decoded. */
const undecodableTask = (length: number) => new Uint8Array(length).fill(0xff)

/**
 * A task file one byte over the limit is refused on its byte count before
 * it is decoded (the owner's ruling R6 on review mx8eleha-9lq3ss, F1, which
 * supersedes R4): the refusal is `TaskReviewBriefTooLarge` with the task's
 * 131072 bytes, not `FileNotUtf8`, and nothing is published, appended or
 * launched. That no byte was read is shown below, with an injected reader.
 */
const oversizedTaskUndecoded = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(harness.taskFile, undecodableTask(131_072))
    const tooLarge = (error: unknown) =>
      Schema.is(TaskReviewBriefTooLarge)(error) &&
      error.bytes === 131_072 &&
      error.limit === 131_071
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      tooLarge,
    )
  })

/**
 * A task file of exactly 131071 undecodable bytes is not refused on its
 * byte count: it reaches decoding and fails there, so the check before
 * decoding is not off by one.
 */
const taskAtLimitDecoded = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(harness.taskFile, undecodableTask(131_071))
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(FileNotUtf8),
    )
  })

/** The task review's context over `harness` with the path inspection `inspect`. */
const inspectedBy = (
  harness: Harness,
  inspect: InspectPath,
): TaskReviewContext => {
  const context = reviewContext(harness)
  return {
    ...context,
    capabilities: { ...context.capabilities, inspectPath: inspect },
  }
}

/**
 * The owner's ruling R6, F1: the task is inspected with the cap, so a
 * task file of 131072 bytes is refused on the size fstat reports and the
 * descriptor read, which records each call, never runs. A check made on
 * the bytes after reading them fails here.
 */
const oversizedTaskUnread = (harness: Harness) => {
  const reads: Array<number> = []
  const recording = (descriptor: number) => {
    reads.push(descriptor)
    return readFileSync(descriptor)
  }
  writeFileSync(harness.taskFile, undecodableTask(131_072))
  const tooLarge = (error: unknown) =>
    Schema.is(TaskReviewBriefTooLarge)(error) &&
    error.bytes === 131_072 &&
    error.limit === 131_071
  harness.client.enqueue(codexReviewClean)
  const run = taskReview(inspectedBy(harness, inspectPathWith(recording)), {
    taskFile: harness.taskFile,
    includes: [],
  })
  return Effect.tap(refusedBefore(harness, run, tooLarge), () =>
    Effect.sync(() => {
      expect(reads).toEqual([])
    }),
  )
}

/**
 * The cap is the task's alone: the task path is inspected with
 * `maxBriefBytes` and each include path without a cap, as `task status`
 * inspects, so an include of any size is read as before.
 */
const capOnTaskOnly = (harness: Harness) =>
  Effect.gen(function* () {
    const caps: Array<readonly [string, number | undefined]> = []
    const recording: InspectPath = (path, maxBytes) => {
      caps.push([path, maxBytes])
      return inspectPath(path, maxBytes)
    }
    const include = `${harness.dir}/include.md`
    writeFileSync(include, "x".repeat(200_000))
    harness.client.enqueue(codexReviewClean)
    yield* taskReview(inspectedBy(harness, recording), {
      taskFile: harness.taskFile,
      includes: [include],
    })
    expect(caps).toEqual([
      [harness.taskFile, maxBriefBytes],
      [include, undefined],
    ])
  })

/**
 * Finding F1 of review mx8f6qdx-g884kb: `productionTaskReview`'s own check
 * before anything is built inspects the task with the cap, so an
 * oversized task is never read there either. The inspection, injected
 * through `productionTaskReviewWith`, records each call and each
 * descriptor read, capped or not; the configuration path names nothing,
 * so a check that let the task through would fail on the configuration
 * instead. A preflight inspecting without the cap, or through the module's
 * own `inspectPath`, fails one of the three assertions.
 */
const preflightNeverReads = (harness: Harness) =>
  Effect.gen(function* () {
    const reads: Array<number> = []
    const recordingRead = (descriptor: number) => {
      reads.push(descriptor)
      return readFileSync(descriptor)
    }
    const calls: Array<readonly [string, number | undefined]> = []
    const recording: InspectPath = (path, maxBytes) => {
      calls.push([path, maxBytes])
      return inspectPathWith(recordingRead)(path, maxBytes)
    }
    writeFileSync(harness.taskFile, undecodableTask(131_072))
    const run = productionTaskReviewWith(recording)(
      `${harness.dir}/no-config.json`,
      {},
      {
        taskFile: harness.taskFile,
        includes: [],
      },
    )
    const exit = yield* Effect.exit(run)
    const tooLarge = (error: unknown) =>
      Schema.is(TaskReviewBriefTooLarge)(error) &&
      error.bytes === 131_072 &&
      error.limit === 131_071
    failsWith(exit, tooLarge)
    expect(calls).toEqual([[harness.taskFile, maxBriefBytes]])
    expect(reads).toEqual([])
  })

describe("a task file too large for any brief", () => {
  it.effect(
    "is never read by productionTaskReview's check before anything is built",
    () => withHarness({}, preflightNeverReads),
  )
  it.effect("is refused on its byte count before it is decoded", () =>
    withHarness({}, oversizedTaskUndecoded),
  )
  it.effect("is decoded when its byte count is exactly the limit", () =>
    withHarness({}, taskAtLimitDecoded),
  )
  it.effect("is refused on fstat's size before any byte is read", () =>
    withHarness({}, oversizedTaskUnread),
  )
  it.effect(
    "is the only path read with a cap; an include of any size is read",
    () => withHarness({}, capOnTaskOnly),
  )
})
