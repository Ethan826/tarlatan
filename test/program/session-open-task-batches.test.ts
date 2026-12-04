// `session open` appends the events batch of the task-review check: the check
// when a path has a review, and the plain open otherwise.
// Split from session-open-task.test.ts; its full header is in
// session-open-task-rulings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { TaskReviewChecked } from "../../src/domain/events.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { addRuling } from "../../src/program/rulings.ts"
import { closeSession } from "../../src/program/session.ts"
import { versionOf } from "../runtime/store-version-fixtures.ts"
import { intent, ruling } from "../features/task-ruling-fixtures.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"
import { digestNow, resolved } from "./task-ruling-fixtures.ts"
import { batches, openOn } from "./session-open-task-fixtures.ts"

const todaysBatchAtTwo = (harness: Harness) =>
  Effect.gen(function* () {
    yield* openOn(harness)
    yield* addRuling(harness.context, {
      text: "A session ruling.",
      supersedes: Option.none(),
    })
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "Again.",
    })
    expect(yield* versionOf(`${harness.dir}/log.sqlite`)).toBe(2)
    yield* openOn(harness)
    expect(batches(harness)).toMatchObject([
      logBatch("SessionOpened", "SnapshotKept", "Approved"),
    ])
    expect(yield* versionOf(`${harness.dir}/log.sqlite`)).toBe(2)
    expect(harness.warned).toEqual([])
  })

const todaysBatchOtherPath = (harness: Harness) =>
  Effect.gen(function* () {
    const other = `${harness.dir}/other.md`
    writeFileSync(other, "Add a greeting.\n")
    yield* append(harness, [
      ruling({ id: 1, path: resolved(other) }),
      intent({ op: "op-1", path: resolved(other), digest: digestNow(other) }),
    ])
    expect(yield* versionOf(`${harness.dir}/log.sqlite`)).toBe(3)
    yield* openOn(harness)
    expect(batches(harness)).toMatchObject([
      logBatch("SessionOpened", "SnapshotKept", "Approved"),
    ])
  })

const checkedFor =
  (seed: (harness: Harness) => ReturnType<typeof append>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* seed(harness)
      yield* openOn(harness)
      const checks = Arr.filter(
        yield* eventsOf(harness),
        Schema.is(TaskReviewChecked),
      )
      expect(
        Arr.map(checks, (check) => [check.review, check.unsettled]),
      ).toEqual([[Option.none(), []]])
      expect(harness.warned).toEqual(["task review: no usable review"])
    })

describe("session open's batch without task history", () => {
  it.effect(
    "is today's on a log at 2 with no task history, which stays at 2",
    () => withHarness({}, todaysBatchAtTwo),
  )
  it.effect(
    "is today's on a log at 3 whose task history is another path's",
    () => withHarness({}, todaysBatchOtherPath),
  )
  it.effect(
    "records the check when the path's only history is one task ruling",
    () =>
      withHarness(
        {},
        checkedFor((harness) =>
          append(harness, [
            ruling({ id: 1, path: resolved(harness.taskFile) }),
          ]),
        ),
      ),
  )
  it.effect(
    "records the check when the path's only history is one incomplete review",
    () =>
      withHarness(
        {},
        checkedFor((harness) =>
          append(harness, [
            intent({
              op: "op-1",
              path: resolved(harness.taskFile),
              digest: digestNow(harness.taskFile),
            }),
          ]),
        ),
      ),
  )
})
