// The announcement of a launch (dogfood-19 owner ruling 3; finding F7),
// over the session harness, whose `announce` records each op id: a step
// and a task review each announce their intent's op exactly once after
// the batch holding it is appended; nothing when that append fails; and
// exactly once, with the intent's op, when the client then fails to start,
// with the start failure as before.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { Intended, TaskReviewIntended } from "../../src/domain/events.ts"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { implement } from "../../src/program/implement.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { failLogWhen } from "./attempt-crash-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** The op of the first event `guard` accepts in the harness's log. */
const loggedOp = (
  harness: Harness,
  guard: (event: unknown) => event is Intended | TaskReviewIntended,
) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(
      Option.map(Arr.findFirst(events, guard), (event) => event.opId),
    ),
  )

/** Whether `exit` failed with `ClientStartFailed`. */
const startFailed = (exit: Exit.Exit<unknown, unknown>) =>
  Option.exists(Exit.findErrorOption(exit), Schema.is(ClientStartFailed))

const stepAnnounced = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    expect(harness.announced).toEqual([])
    yield* implement(harness.context, { waive: false })
    const opId = yield* loggedOp(harness, Schema.is(Intended))
    expect(harness.announced).toEqual([opId])
  })

const stepAppendFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLogWhen(harness, Schema.is(Intended))
    const exit = yield* Effect.exit(
      implement(harness.context, { waive: false }),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    expect(harness.announced).toEqual([])
  })

const stepStartFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.startFails = true
    const exit = yield* Effect.exit(
      implement(harness.context, { waive: false }),
    )
    harness.inject.startFails = false
    expect(startFailed(exit)).toBe(true)
    const opId = yield* loggedOp(harness, Schema.is(Intended))
    expect(harness.announced).toEqual([opId])
  })

const taskReviewAnnounced = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexReviewClean)
    const opId = yield* loggedOp(harness, Schema.is(TaskReviewIntended))
    expect(harness.announced).toEqual([opId])
  })

const taskReviewAppendFails = (harness: Harness) =>
  Effect.gen(function* () {
    failLogWhen(harness, Schema.is(TaskReviewIntended))
    const exit = yield* Effect.exit(reviewedTask(harness, codexReviewClean))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(harness.announced).toEqual([])
  })

const taskReviewStartFails = (harness: Harness) =>
  Effect.gen(function* () {
    harness.inject.startFails = true
    const exit = yield* Effect.exit(reviewedTask(harness, codexReviewClean))
    harness.inject.startFails = false
    expect(startFailed(exit)).toBe(true)
    const opId = yield* loggedOp(harness, Schema.is(TaskReviewIntended))
    expect(harness.announced).toEqual([opId])
  })

describe("a step's announcement", () => {
  it.effect("names the intent's op once", () => withHarness({}, stepAnnounced))
  it.effect("is not made when the intent's append fails", () =>
    withHarness({}, stepAppendFails),
  )
  it.effect("is made once when the client then fails to start", () =>
    withHarness({}, stepStartFails),
  )
})

describe("a task review's announcement", () => {
  it.effect("names the intent's op once", () =>
    withHarness({}, taskReviewAnnounced),
  )
  it.effect("is not made when the intent's append fails", () =>
    withHarness({}, taskReviewAppendFails),
  )
  it.effect("is made once when the client then fails to start", () =>
    withHarness({}, taskReviewStartFails),
  )
})
