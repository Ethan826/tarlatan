// The read outcome is its own schema (dogfood-35 ruling 1, task review
// F4): it encodes `NotRun(TimedOut)` as `{_tag: "NotRun", reason:
// "TimedOut"}`, and `await`'s end keeps 0.3.4's shape (ruling 4). The fixed
// 0.3.4 log of check-log-fixtures.ts, a check recorded `Failed` whose
// command timed out, reads `NotRun(TimedOut)`, while the same check whose
// command exited 1 reads `Failed` (ruling 3). Counterexamples: reading
// keyed on the recorded outcome alone; a read outcome encoded in another
// shape. New behavior: this file imports this build's read outcome and
// does not load on the base (no base stub). The log's codec and fold
// regression guards, which do, are in check-log-codec.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
import { Failed } from "../../src/domain/check-endings.ts"
import {
  CheckEndRead,
  ReadCheckOutcome,
} from "../../src/domain/check-read-outcome.ts"
import { OpId } from "../../src/domain/ids.ts"
import { endedOutcome } from "../../src/features/check-read-outcome.ts"
import { checksIn } from "../../src/features/check-record.ts"
import { timedOutRead } from "../features/check-timed-out-fixtures.ts"
import { eventsOf, exitedLog, timedOutLog } from "./check-log-fixtures.ts"

const encodeRead = Schema.encodeUnknownResult(ReadCheckOutcome)
const encodeEnd = Schema.encodeUnknownResult(CheckEndRead)

describe("the read outcome, its own schema beside the log's", () => {
  it("encodes the read outcome and await's end with 0.3.4's shapes", () => {
    expect(encodeRead(timedOutRead)).toEqual(
      Result.succeed({ _tag: "NotRun", reason: "TimedOut" }),
    )
    expect(encodeRead(new Failed())).toEqual(Result.succeed({ _tag: "Failed" }))
    const end = new CheckEndRead({
      opId: OpId.make("ck-1"),
      outcome: timedOutRead,
    })
    expect(encodeEnd(end)).toEqual(
      Result.succeed({
        _tag: "CheckEnded",
        opId: "ck-1",
        outcome: { _tag: "NotRun", reason: "TimedOut" },
      }),
    )
  })

  it("reads the fixed 0.3.4 log's timed-out check as NotRun(TimedOut)", () => {
    const timed = eventsOf(timedOutLog)
    const exited = eventsOf(exitedLog)
    expect(timed).toHaveLength(3)
    expect(Arr.map(checksIn(timed), endedOutcome)).toEqual([
      Option.some(timedOutRead),
    ])
    expect(Arr.map(checksIn(exited), endedOutcome)).toEqual([
      Option.some(new Failed()),
    ])
  })
})
