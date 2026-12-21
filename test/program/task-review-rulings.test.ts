// The task review's brief with the task path's rulings, through the
// Program (dogfood-18 owner ruling 3): the rulings in force, T2 made
// before an edit of the task and so at an earlier digest, listed with
// their text, digest and settled ids, and a superseded T1 left out; a
// ruling whose text alone makes the brief too large, and one holding a
// NUL (seeded into the log, since an argument cannot carry one), refuse
// the review before anything is published, appended or launched.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { TaskReviewIntended } from "../../src/domain/events.ts"
import {
  maxBriefBytes,
  TaskReviewBriefHasNul,
  TaskReviewBriefTooLarge,
} from "../../src/domain/task-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { ruling } from "../features/task-ruling-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"
import { refusedBefore, reviewedTask } from "./task-review-fixtures.ts"
import { digestNow, resolved } from "./task-ruling-fixtures.ts"

const listedInForce = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    const before = digestNow(harness.taskFile)
    yield* append(harness, [
      ruling({ id: 1, path, digest: before, text: "Superseded text. /old/f" }),
      ruling({
        id: 2,
        path,
        digest: before,
        supersedes: 1,
        settles: ["op-1:F2"],
        text: "In force.\nSecond line. /ruling/f /shared/f",
      }),
    ])
    writeFileSync(harness.taskFile, "Add a greeting, edited. /shared/f\n")
    yield* reviewedTask(harness, codexReviewClean)
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    const brief = readFileSync(intended.brief.path, "utf8")
    expect(intended.taskSha256).not.toBe(before)
    expect(brief).toContain(
      `T2, made at digest ${before}, settles "op-1:F2":\nIn force.\n` +
        `Second line. /ruling/f /shared/f\n\n## If something is denied`,
    )
    expect(brief).toContain(
      "## Owner's task rulings (not to be reopened)\n\nThese rulings are " +
        "the owner's",
    )
    expect(brief).not.toContain("Superseded text.")
    expect(brief).not.toContain("T1,")
    expect(brief).toContain(
      "## Paths to check\n\nOutside the worktree\n- /ruling/f\n" +
        "- /shared/f\n\nWith a protected name\nnone\n\n",
    )
    expect(brief).not.toContain("/old/f")
  })

const tooLargeByRuling = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [
      ruling({
        id: 1,
        path: resolved(harness.taskFile),
        text: "x".repeat(maxBriefBytes),
      }),
    ])
    yield* refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(TaskReviewBriefTooLarge),
    )
  })

const nulInRuling = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [
      ruling({
        id: 1,
        path: resolved(harness.taskFile),
        text: "Before\u0000after.",
      }),
    ])
    yield* refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(TaskReviewBriefHasNul),
    )
  })

describe("the task review's brief and the task's rulings", () => {
  it.effect(
    "lists the ruling in force at its earlier digest, with its settled " +
      "ids and text, and not the superseded one",
    () => withHarness({}, listedInForce),
  )
  it.effect(
    "refuses a brief made too large by a ruling's text, before " +
      "publishing or launching",
    () => withHarness({}, tooLargeByRuling),
  )
  it.effect(
    "refuses a brief holding a NUL from a ruling, before publishing or " +
      "launching",
    () => withHarness({}, nulInRuling),
  )
})
