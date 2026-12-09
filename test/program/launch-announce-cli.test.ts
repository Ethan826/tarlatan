// The announcement through the CLI's `main` when a launch fails at or
// after its intent (dogfood-19 owner rulings 1 and 3; review
// mxaktamk-op9wq8, finding F2), for both intent paths, `implement` and
// `task review`. A trigger planted in the project log refuses the insert
// of the intent: the command exits 1 with stdout empty, no `Launching`
// line and the `ProjectLogError` carrying the trigger's message on stderr
// (review mxam4umw-8jtrin, F2), and the intent is not in the log. A
// client that the pin check still reads but that can no longer be started
// (the fake takes away its own execute permission when asked for its
// version): the command exits 1
// with stdout empty, stderr opening with the one `Launching` line of the
// logged intent's op, and the `ClientStartFailed` diagnostic, a task
// review's with the brief redacted as before.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { Intended, TaskReviewIntended } from "../../src/domain/events.ts"
import { rawExec } from "../runtime/store-version-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { withLayout } from "./production-harness-layout.ts"
import { cli, openedSession } from "./production-harness-run.ts"
import {
  failedAnnounced,
  failedAtAppend,
  loggedOps,
  refusingTrigger,
  taskReviewReady,
  wrapUnstartable,
} from "./launch-announce-cli-fixtures.ts"

const implementAppendFails = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const trigger = refusingTrigger("Intended")
      yield* rawExec(`${layout.state}/log.sqlite`, trigger)
      failedAtAppend(yield* cli(layout, ["implement", "--waive"]))
      expect(yield* loggedOps(layout, Schema.is(Intended))).toEqual([])
    }),
  )

const implementStartFails = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      wrapUnstartable(layout)
      const env = { FAKE_UNSTARTABLE: "1" }
      const run = yield* cli(layout, ["implement", "--waive"], { env })
      const ops = yield* loggedOps(layout, Schema.is(Intended))
      expect(Arr.length(ops)).toBe(1)
      failedAnnounced(run, ops[0] ?? "")
    }),
  )

const taskReviewAppendFails = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* taskReviewReady(layout)
      const trigger = refusingTrigger("TaskReviewIntended")
      yield* rawExec(`${layout.state}/log.sqlite`, trigger)
      const words = ["task", "review", layout.taskFile]
      failedAtAppend(yield* cli(layout, words, withHome(layout)))
      const ops = yield* loggedOps(layout, Schema.is(TaskReviewIntended))
      expect(ops).toEqual([])
    }),
  )

const taskReviewStartFails = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* taskReviewReady(layout)
      wrapUnstartable(layout)
      const env = { FAKE_UNSTARTABLE: "1" }
      const words = ["task", "review", layout.taskFile]
      const run = yield* cli(layout, words, withHome(layout, { env }))
      const ops = yield* loggedOps(layout, Schema.is(TaskReviewIntended))
      expect(Arr.length(ops)).toBe(1)
      failedAnnounced(run, ops[0] ?? "")
      expect(Arr.join(run.err, "\n")).toContain("<brief: ")
    }),
  )

describe("a launch failing at its intent, through the CLI", () => {
  it.effect(
    "implement: a refused intent append announces nothing",
    implementAppendFails,
    endToEndMillis,
  )
  it.effect(
    "implement: a client that cannot start was announced once",
    implementStartFails,
    endToEndMillis,
  )
  it.effect(
    "task review: a refused intent append announces nothing",
    taskReviewAppendFails,
    endToEndMillis,
  )
  it.effect(
    "task review: a client that cannot start was announced once",
    taskReviewStartFails,
    endToEndMillis,
  )
})
