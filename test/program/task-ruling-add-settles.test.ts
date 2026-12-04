// `task ruling add` settles findings of recorded reviews of the path at any
// digest, and refuses another path.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { FindingsRecorded } from "../../src/domain/events.ts"
import { afterFindings } from "./handoff-steps.ts"
import { OpId } from "../../src/domain/ids.ts"
import { TaskFindingNotRecorded } from "../../src/domain/task-rulings.ts"
import { digestA } from "../features/task-ruling-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  digestNow,
  refusedUnchanged,
  resolved,
  ruled,
  seededReview,
} from "./task-ruling-fixtures.ts"

const settled = (op: string, findingId: string) => ({
  reviewOpId: OpId.make(op),
  findingId,
})

const settlesRecorded = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    yield* seededReview(harness, "op-1", path, digestA, ["F1", "R2:F1"])
    yield* seededReview(harness, "op-2", path, digestNow(harness.taskFile), [
      "F1",
      "F2",
    ])
    const added = yield* ruled(harness, {
      settles: [
        settled("op-2", "F2"),
        settled("op-2", "F1"),
        settled("op-2", "F2"),
        settled("op-1", "F1"),
        settled("op-1", "R2:F1"),
      ],
    })
    expect(added.settles).toEqual([
      "op-2:F2",
      "op-2:F1",
      "op-1:F1",
      "op-1:R2:F1",
    ])
  })

const settlesRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    yield* seededReview(harness, "op-1", path, digestA, ["F1"])
    yield* seededReview(harness, "op-2", path, digestNow(harness.taskFile), [
      "F2",
    ])
    yield* seededReview(
      harness,
      "op-9",
      `${harness.dir}/other.md`,
      digestNow(harness.taskFile),
      ["F1", "F2"],
    )
    const refused = (op: string, findingId: string) =>
      refusedUnchanged(
        harness,
        ruled(harness, { settles: [settled(op, findingId)] }),
        Schema.is(TaskFindingNotRecorded),
      )
    yield* refused("op-9", "F2")
    yield* refused("op-9", "F1")
    yield* refused("op-1", "F2")
    yield* refused("op-2", "F1")
    yield* refused("op-1", "F7")
    yield* afterFindings(harness)
    const sessionReview = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(FindingsRecorded)),
    )
    const sessionFinding = yield* Effect.fromOption(
      Arr.head(sessionReview.findings),
    )
    yield* refused(sessionReview.reviewOpId, sessionFinding.id)
    expect(
      (yield* ruled(harness, {
        settles: [settled("op-1", "F1"), settled("op-2", "F2")],
      })).settles,
    ).toEqual(["op-1:F1", "op-2:F2"])
  })

describe("task ruling add's --settles", () => {
  it.effect(
    "records findings of recorded reviews of the path at any digest, " +
      "each qualified id once",
    () => withHarness({}, settlesRecorded),
  )
  it.effect(
    "refuses another path's review, a finding paired with the wrong " +
      "review of the path, an unrecorded finding and a session review's op",
    () => withHarness({ repository: true }, settlesRefused),
    repositoryHarnessMillis,
  )
})
