// `task review` takes the brief and the digest from the copy when Codex edits
// the task file.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { TaskReviewIntended } from "../../src/domain/events.ts"
import { taskReview } from "../../src/program/task-review.ts"
import type * as taskContext from "../../src/program/task-review-context.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { reviewContext } from "./task-review-fixtures.ts"
import { digestOf, taskText } from "./task-review-main-fixtures.ts"

/**
 * The task review's context over `harness`, with the task file at
 * `harness.taskFile` rewritten as `text` just after the task copy is
 * published (correction 1, finding F6): a review that published the copy
 * and then read the original again to build its brief would take `text`.
 */
const editedAtCopy = (
  harness: Harness,
  text: string,
): taskContext.TaskReviewContext => {
  const context = reviewContext(harness)
  const { stateFiles } = context.capabilities
  const editing =
    (publishWith: typeof stateFiles.publish): typeof stateFiles.publish =>
    (path, bytes) =>
      Effect.tap(publishWith(path, bytes), () =>
        Effect.sync(() => {
          if (path.endsWith(".task.md")) writeFileSync(harness.taskFile, text)
        }),
      )
  const edited = {
    ...stateFiles,
    publish: editing(stateFiles.publish),
    publishPrivate: editing(stateFiles.publishPrivate),
  }
  return {
    ...context,
    capabilities: { ...context.capabilities, stateFiles: edited },
  }
}

const copyNotOriginal = (harness: Harness) =>
  Effect.gen(function* () {
    const editing = {
      ...codexReviewClean,
      alongside: () => {
        writeFileSync(harness.taskFile, "Edited while the review ran.\n")
      },
    }
    harness.client.enqueue(editing)
    const recorded = yield* taskReview(
      editedAtCopy(harness, "Edited at the copy.\n"),
      {
        taskFile: harness.taskFile,
        includes: [],
      },
    )
    const stem = `${harness.dir}/task-review.${recorded.opId}`
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    expect(readFileSync(harness.taskFile, "utf8")).toBe(
      "Edited while the review ran.\n",
    )
    expect(readFileSync(`${stem}.task.md`, "utf8")).toBe(taskText)
    expect(intended.taskSha256).toBe(digestOf(`${stem}.task.md`))
    expect(intended.taskSha256).not.toBe(digestOf(harness.taskFile))
    const brief = readFileSync(`${stem}.brief.md`, "utf8")
    expect(brief).toContain("Add a greeting.")
    expect(brief).not.toContain("Edited")
    expect(Arr.last(harness.client.launches[0]?.argv ?? [])).toEqual(
      Option.some(brief),
    )
  })

describe("task review", () => {
  it.effect(
    "takes the brief and the digest from the copy when Codex edits the " +
      "task file",
    () => withHarness({}, copyNotOriginal),
  )
})
