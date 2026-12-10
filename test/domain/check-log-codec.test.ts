// The log's vocabulary does not widen (dogfood-35 ruling 1, task review
// F4), and a 0.3.4 log folds as before (ruling 3). A serialized
// `CheckEnded` holding `NotRun(TimedOut)` fails to decode from the log; one
// holding `NotRun(Interrupted)` decodes as in 0.3.4. A fixed 0.3.4 log
// holding a check whose command timed out re-encodes to its own JSON,
// decodes to `Failed` with its `TimedOut` entry, and folds to fixed
// fields: the open session alone, no attempt, report, correction, finding
// or change, and no `checks`, the same fold as the open alone and as the
// same check whose command exited 1. Counterexamples: the log codec
// accepting `NotRun(TimedOut)`; a fold that changes. All regression guards:
// this file imports only modules that exist at v0.3.4 and passes there with
// no base stub. The read outcome of the same fixture is in
// check-read-codec.test.ts (new behavior).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Result, Schema } from "effect"
import {
  CheckNotRunReasons,
  Exited,
  Failed,
  NotRun,
  TimedOut,
} from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
} from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { foldSession } from "../../src/features/session.ts"
import { opened } from "../features/session-fixtures.ts"
import {
  decodeLog,
  encodeLog,
  endText,
  eventsOf,
  exitedLog,
  parsedJson,
  timedOutLog,
} from "./check-log-fixtures.ts"

describe("the log's codec and fold stay 0.3.4's", () => {
  it("refuses a CheckEnded holding NotRun(TimedOut) from the log", () => {
    const text = endText('{"_tag":"NotRun","reason":"TimedOut"}')
    expect(Result.isFailure(decodeLog(text))).toBe(true)
  })

  it("decodes a CheckEnded holding NotRun(Interrupted) as in 0.3.4", () => {
    const text = endText('{"_tag":"NotRun","reason":"Interrupted"}')
    const interrupted = new NotRun({ reason: CheckNotRunReasons.Interrupted })
    expect(decodeLog(text)).toEqual(
      Result.succeed([
        new CheckEnded({ opId: OpId.make("ck-1"), outcome: interrupted }),
      ]),
    )
  })

  it("decodes, re-encodes and folds a fixed 0.3.4 log as before", () => {
    const timed = eventsOf(timedOutLog)
    const exited = eventsOf(exitedLog)
    expect(timed).toHaveLength(3)
    const written = Result.map(encodeLog(timed), parsedJson)
    expect(written).toEqual(Result.succeed(parsedJson(timedOutLog)))
    const ended = Arr.filter(timed, Schema.is(CheckEnded))
    expect(ended.map((each) => each.outcome)).toEqual([new Failed()])
    const entries = Arr.filter(timed, Schema.is(CheckCommandRecorded))
    expect(entries.map((each) => each.ending)).toEqual([new TimedOut()])
    const exitedEntries = Arr.filter(exited, Schema.is(CheckCommandRecorded))
    expect(exitedEntries.map((each) => each.ending)).toEqual([
      new Exited({ code: 1 }),
    ])
    const folded = foldSession([opened(), ...timed])
    expect(folded.state).toMatchObject({
      _tag: "OpenNoAttempt",
      session: {
        opened: opened(),
        attempts: [],
        reports: [],
        corrections: 0,
        findings: [],
        postReviewChanges: [],
      },
    })
    expect(folded.state).not.toHaveProperty("session.checks")
    expect(folded).toEqual(foldSession([opened()]))
    expect(folded).toEqual(foldSession([opened(), ...exited]))
  })
})
