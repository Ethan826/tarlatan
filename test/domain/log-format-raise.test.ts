// `batchFormat` takes the highest format in a batch, and `raisedLogVersion`
// raises a log only to a format of at least 2 above its version, never
// lowering it; since dogfood-55 an overrule elsewhere's batch needs 6 and
// raises a log at 1 to 5 to 6. Moved from store-version-format.test.ts,
// whose full header it shares, when that module reached its length limit
// (dogfood-55); the first three cases are unchanged.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Released } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { batchFormat, raisedLogVersion } from "../../src/domain/log-format.ts"
import {
  findingsRecorded,
  overruledElsewhere,
  taskReviewIntended,
} from "./store-version-fixtures.ts"

describe("batchFormat and raisedLogVersion", () => {
  const released = new Released({ opId: OpId.make("op-1") })

  it(
    "is the highest format in the batch, and 1 for a batch of v0.1 events " +
      "or none",
    () => {
      expect(batchFormat([])).toBe(1)
      expect(batchFormat([released])).toBe(1)
      expect(batchFormat([released, findingsRecorded])).toBe(2)
      expect(
        batchFormat([findingsRecorded, taskReviewIntended, released]),
      ).toBe(3)
    },
  )

  it(
    "raises to the batch's format only when it is at least 2 and above the " +
      "log's version",
    () => {
      expect(raisedLogVersion(0, 1)).toEqual(Option.none())
      expect(raisedLogVersion(1, 1)).toEqual(Option.none())
      expect(raisedLogVersion(0, 2)).toEqual(Option.some(2))
      expect(raisedLogVersion(1, 2)).toEqual(Option.some(2))
      expect(raisedLogVersion(2, 2)).toEqual(Option.none())
      expect(raisedLogVersion(1, 3)).toEqual(Option.some(3))
      expect(raisedLogVersion(2, 3)).toEqual(Option.some(3))
    },
  )

  it("never lowers a version: a log at 3 stays at 3 for every format", () => {
    expect(raisedLogVersion(3, 1)).toEqual(Option.none())
    expect(raisedLogVersion(3, 2)).toEqual(Option.none())
    expect(raisedLogVersion(3, 3)).toEqual(Option.none())
  })

  it("raises a log at 1 to 5 to 6 with an overrule elsewhere's batch", () => {
    const needed = batchFormat([findingsRecorded, overruledElsewhere])
    expect(needed).toBe(6)
    const raised = [1, 2, 3, 4, 5].map((present) =>
      raisedLogVersion(present, needed),
    )
    expect(raised).toEqual([1, 2, 3, 4, 5].map(() => Option.some(6)))
    expect(raisedLogVersion(6, needed)).toEqual(Option.none())
  })
})
