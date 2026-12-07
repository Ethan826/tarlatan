// `session open`'s task rulings and check through the Program (dogfood-18
// owner rulings 4 and 14): the rulings in force copied as R1..Rn after
// `SessionOpened`, each with its source's spelling, id and digest, then
// `TaskReviewChecked`, in one batch; a later session ruling takes the next
// id and every ruling reaches the implement brief; the batch is today's
// when the path has no review and no ruling, whatever other paths hold;
// the task file is read once, whole, and refused when it is not a
// regular file.

// `session open`'s task rulings and check through the Program (dogfood-18
// owner rulings 4 and 14): the rulings in force copied as R1..Rn after
// `SessionOpened`, each with its source's spelling, id and digest, then
// `TaskReviewChecked`, in one batch; a later session ruling takes the next
// id and every ruling reaches the implement brief; and with two usable
// reviews at the digest the check names the one recorded last, whatever
// the order of their intents. The plain batch and the task file are in
// session-open-task-batches.test.ts and session-open-task-file.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { symlinkSync } from "node:fs"
import { RulingAdded, TaskReviewChecked } from "../../src/domain/events.ts"
import { implement } from "../../src/program/implement.ts"
import { addRuling } from "../../src/program/rulings.ts"
import {
  changes,
  digestA,
  intent,
  ruling,
} from "../features/task-ruling-fixtures.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"
import { digestNow, resolved } from "./task-ruling-fixtures.ts"
import { batches, openOn } from "./session-open-task-fixtures.ts"

const copiedInOneBatch = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    const upper = Str.toUpperCase(path)
    yield* append(harness, [
      ruling({ id: 1, path, text: "First." }),
      ruling({ id: 2, path, digest: digestA, supersedes: 1, text: "Second." }),
      ruling({
        id: 3,
        path: upper,
        digest: digestNow(harness.taskFile),
        text: "Third.\nTwo lines.",
      }),
    ])
    const link = `${harness.dir}/link.md`
    symlinkSync(harness.taskFile, link)
    yield* openOn(harness, link)
    expect(batches(harness)).toMatchObject([
      logBatch(
        "SessionOpened",
        "PolicyRecorded",
        "RulingAdded",
        "RulingAdded",
        "TaskReviewChecked",
        "SnapshotKept",
        "Approved",
      ),
    ])
    const copies = Arr.filter(yield* eventsOf(harness), Schema.is(RulingAdded))
    expect(
      Arr.map(copies, (copy) => [
        copy.rulingId,
        copy.text,
        copy.supersedes,
        copy.fromTaskRuling,
      ]),
    ).toEqual([
      [
        "R1",
        "Second.",
        Option.none(),
        Option.some({ taskPath: path, rulingId: "T2", taskSha256: digestA }),
      ],
      [
        "R2",
        "Third.\nTwo lines.",
        Option.none(),
        Option.some({
          taskPath: upper,
          rulingId: "T3",
          taskSha256: digestNow(harness.taskFile),
        }),
      ],
    ])
    const added = yield* addRuling(harness.context, {
      text: "Fourth.",
      supersedes: Option.none(),
    })
    expect(added.rulingId).toBe("R3")
    yield* implement(harness.context, { waive: false })
    const brief = harness.client.launches[0]?.argv[2] ?? ""
    expect(brief).toContain(
      "## Owner rulings\n\nR1: Second.\n\nR2: Third.\nTwo lines.\n\nR3: " +
        "Fourth.\n\n## What to do",
    )
  })

/**
 * Finding F2 of review mx91aujk-ihnyle: two usable reviews of the path at
 * the session's digest, their intents appended in the order `intents` and
 * their records in the order `records`. The appended check must name the
 * review recorded last, the second of `records`, and list that review's
 * finding as unsettled. Run with the records in the intents' opposite
 * order and in the same order, so selecting by either intent names the
 * wrong review in one of the runs.
 */
const laterRecordChecked =
  (intents: readonly [string, string], records: readonly [string, string]) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const spec = (op: string) => ({
        op,
        path: resolved(harness.taskFile),
        digest: digestNow(harness.taskFile),
      })
      const recordOf = (op: string) =>
        Arr.drop(changes(spec(op), [`${op}-only`]), 1)
      const expected = records[1]
      yield* append(harness, [
        intent(spec(intents[0])),
        intent(spec(intents[1])),
        ...recordOf(records[0]),
        ...recordOf(expected),
      ])
      yield* openOn(harness)
      const checks = Arr.filter(
        yield* eventsOf(harness),
        Schema.is(TaskReviewChecked),
      )
      expect(
        Arr.map(checks, (check) => [
          Option.map(check.review, (review) => review.opId),
          check.unsettled,
        ]),
      ).toEqual([[Option.some(expected), [`${expected}:${expected}-only`]]])
    })

describe("session open's task rulings", () => {
  it.effect(
    "copies the rulings in force as R1..Rn with their provenance, then " +
      "the check, in one batch",
    () => withHarness({}, copiedInOneBatch),
  )
})

describe(
  "session open's recorded check with two " + "usable reviews at the digest",
  () => {
    it.effect(
      "names the one recorded last when the records come in the intents' " +
        "opposite order",
      () =>
        withHarness({}, laterRecordChecked(["op-1", "op-2"], ["op-2", "op-1"])),
    )
    it.effect(
      "names the one recorded last when the records come in the intents' order",
      () =>
        withHarness({}, laterRecordChecked(["op-1", "op-2"], ["op-1", "op-2"])),
    )
  },
)
