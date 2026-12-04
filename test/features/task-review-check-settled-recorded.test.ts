// `settledRecorded`: accepts a finding of a recorded review of the path at an
// earlier digest, and refuses another path.
import { describe, it, expect } from "@effect/vitest"
import { OpId } from "../../src/domain/ids.ts"
import {
  changes,
  digestB,
  otherPath,
  intent,
  taskPath,
} from "./task-ruling-fixtures.ts"
import { Result } from "effect"
import { TaskFindingNotRecorded } from "../../src/domain/task-rulings.ts"
import { settledRecorded } from "../../src/features/task-review-check.ts"

describe("settledRecorded", () => {
  const settled = (op: string, findingId: string) => ({
    reviewOpId: OpId.make(op),
    findingId,
  })
  const log = [
    ...changes({ op: "op-1", digest: digestB }, ["F1", "R2:F1"]),
    ...changes({ op: "op-9", path: otherPath }, ["F2"]),
    intent({ op: "op-5" }),
  ]
  const refusal = (op: string, findingId: string) =>
    Result.fail(
      new TaskFindingNotRecorded({
        taskPath,
        reviewOpId: OpId.make(op),
        findingId,
      }),
    )

  it(
    "accepts a finding of a recorded review of the path at an earlier " +
      "digest, a colon in its id included",
    () => {
      expect(
        settledRecorded(log, taskPath, [
          settled("op-1", "F1"),
          settled("op-1", "R2:F1"),
        ]),
      ).toEqual(Result.void)
    },
  )

  it(
    "refuses another path's review, an intent with no record, a session " +
      "review's op and an unrecorded finding",
    () => {
      expect(settledRecorded(log, taskPath, [settled("op-9", "F2")])).toEqual(
        refusal("op-9", "F2"),
      )
      expect(settledRecorded(log, taskPath, [settled("op-5", "F1")])).toEqual(
        refusal("op-5", "F1"),
      )
      expect(
        settledRecorded(log, taskPath, [settled("s-1-op-2", "F1")]),
      ).toEqual(refusal("s-1-op-2", "F1"))
      expect(
        settledRecorded(log, taskPath, [
          settled("op-1", "F1"),
          settled("op-1", "F7"),
        ]),
      ).toEqual(refusal("op-1", "F7"))
    },
  )
})
