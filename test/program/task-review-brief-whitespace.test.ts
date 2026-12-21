// The task's exact text in a task review's brief, through the Program
// (dogfood-18a ruling 4): trailing whitespace and a lone byte order mark
// reach the published brief, which is the launched argument and whose
// recorded digest is the SHA-256 of its bytes; and the 131071-byte limit
// is measured on the brief with the whitespace kept, in bytes. A task file
// whose own bytes exceed the limit cannot fit any brief and is refused on
// the size fstat reports, before any byte is read (the owner's ruling R6).

// The task's exact text in a task review's brief, through the Program
// (dogfood-18a ruling 4): trailing whitespace and a lone byte order mark
// reach the published brief, which is the launched argument and whose
// recorded digest is the SHA-256 of its bytes; and the 131071-byte limit
// is measured on the brief with the whitespace kept, in bytes: a brief of
// exactly that size is reviewed and one byte more is refused. A task file
// too large for any brief is in task-review-brief-too-large.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { TextDecoder, TextEncoder } from "node:util"
import { Clients } from "../../src/domain/clients.ts"
import { TaskReviewIntended, WorktreeClean } from "../../src/domain/events.ts"
import { TaskReviewBriefTooLarge } from "../../src/domain/task-review.ts"
import { taskReviewBrief } from "../../src/format/task-review-brief.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { refusedBefore, reviewedTask } from "./task-review-fixtures.ts"
import {
  populatedPaths,
  taskWithPaths,
} from "../format/task-review-path-fixtures.ts"

const encoder = new TextEncoder()

/**
 * A strict decoder that keeps a leading byte order mark, so the test sees every
 * byte as text.
 */
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/**
 * Reviews the harness's task file written as `bytes`; the published brief's
 * bytes, checked against the record and the launch.
 */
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

/**
 * The task's text before its padding: 40,000 euro signs, 120,000 bytes but
 * 40,000 characters.
 */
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
      client: Clients.Codex,
      worktreeRoot: harness.worktree.path,
      home: Option.some("/home/owner"),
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

const pathsPushOverLimit = (harness: Harness) =>
  Effect.suspend(() => {
    const task = taskWithPaths + "\n" + multibyte
    const sectionBytes = encoder.encode(populatedPaths + "\n\n").byteLength
    const oldBytes = briefBytes(harness, task) - sectionBytes
    const padded = task + " ".repeat(131_070 - oldBytes)
    const expectedBytes = 131_070 + sectionBytes
    expect(briefBytes(harness, padded)).toBe(expectedBytes)
    writeFileSync(harness.taskFile, padded)
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      (error) =>
        Schema.is(TaskReviewBriefTooLarge)(error) &&
        error.bytes === expectedBytes &&
        error.limit === 131_071,
    )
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

describe("the brief's limit with the task's trailing whitespace kept", () => {
  it.effect("refuses a task pushed over the old limit by Paths to check", () =>
    withHarness({}, pathsPushOverLimit),
  )
  it.effect("reviews a task whose brief is exactly 131071 bytes", () =>
    withHarness({}, atLimitReviewed),
  )
  it.effect(
    "refuses a task whose trailing whitespace makes the brief 131072 bytes",
    () => withHarness({}, pastLimitRefused),
  )
})
