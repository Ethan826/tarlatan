// The `--settles` reference and the task ruling id (dogfood-18 owner
// ruling 1): `<opId>:<findingId>` split at the first `:`, so a finding id
// may hold `:`; a bare id, a word with no `:` and an empty finding id are
// refused; a task ruling id is `T` and a number with no leading zero.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { OpId, TaskRulingId } from "../../src/domain/ids.ts"
import { settledFindingOf } from "../../src/domain/task-rulings.ts"

describe("settledFindingOf", () => {
  it(
    "reads <opId>:<findingId>, the finding id after the first colon " + "whole",
    () => {
      expect(settledFindingOf("op-1:F2")).toEqual(
        Option.some({ reviewOpId: OpId.make("op-1"), findingId: "F2" }),
      )
      expect(settledFindingOf("op-1:R2:F1")).toEqual(
        Option.some({ reviewOpId: OpId.make("op-1"), findingId: "R2:F1" }),
      )
    },
  )

  it(
    "refuses a bare id, a word with no colon, an empty finding id and a " +
      "part before the colon that is no op id",
    () => {
      expect(settledFindingOf("F2")).toEqual(Option.none())
      expect(settledFindingOf("x")).toEqual(Option.none())
      expect(settledFindingOf("op-1:")).toEqual(Option.none())
      expect(settledFindingOf(":F1")).toEqual(Option.none())
      expect(settledFindingOf("a b:F1")).toEqual(Option.none())
    },
  )
})

describe("TaskRulingId", () => {
  it("accepts T and a number with no leading zero, and nothing else", () => {
    const isId = Schema.is(TaskRulingId)
    expect(["T1", "T9", "T10"].map(isId)).toEqual([true, true, true])
    expect(["T0", "T01", "R1", "t1", "T", "T1 "].map(isId)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ])
  })
})
