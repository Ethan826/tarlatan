// A task file too large for any brief: refused on its byte count or on `fstat`,
// never read by `productionTaskReview`, decoded at exactly the limit, and
// capped for the task alone, not for an include.
// Split from task-review-brief-text.test.ts; its full header is in
// task-review-brief-whitespace.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  maxBriefBytes,
  TaskReviewBriefTooLarge,
} from "../../src/domain/task-review.ts"
import { FileNotUtf8 } from "../../src/program/session-errors.ts"
import {
  productionTaskReviewWith,
  taskReview,
} from "../../src/program/task-review.ts"
import type * as taskContext from "../../src/program/task-review-context.ts"
import {
  type InspectPath,
  inspectPath,
  inspectPathWith,
} from "../../src/runtime/file-presence.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith } from "./session-steps.ts"
import {
  refusedBefore,
  reviewContext,
  reviewedTask,
} from "./task-review-fixtures.ts"

/**
 * A task of `length` bytes of 0xFF, which no UTF-8 decoder accepts, so a
 * refusal other than `FileNotUtf8` shows it was never decoded.
 */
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

/**
 * The task review's context over `harness` with the path inspection `inspect`.
 */
const inspectedBy = (
  harness: Harness,
  inspect: InspectPath,
): taskContext.TaskReviewContext => {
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
        follow: false,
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
