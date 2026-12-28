// Project log format raise: v0.1.1 events leave a log at 1, `FindingsRecorded`
// raises it to 2, and a refused or failed append rolls the raise back. Also
// an append after the log was stamped newer or reset to 0 since the open, and
// the reopening of a log at 2.
// Split from project-log.test.ts; its full header is in project-log.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { PositionMoved, ProjectLogError } from "../../src/domain/events.ts"
import { knownLogVersion } from "../../src/domain/store-version.ts"
import { rawExec, setVersion, versionOf } from "./store-version-fixtures.ts"
import {
  at,
  bound,
  released,
  adopted,
  findingsRecorded,
  withDir,
  eventsOf,
  logIn,
  openedOnce,
} from "./project-log-fixtures.ts"

// The raise (v0.2.0, dogfood-6): a log at 1 is raised to 2 by the first
// append that holds an event v0.1.1 does not decode, inside that append's
// transaction, and by nothing else.

/**
 * The message of the append's refusal when its transaction reads `found`;
 * the release knows 6 since dogfood-55 ("Rules"; 5 from dogfood-22).
 */
const unwritableReason = (found: number) =>
  `project log format version ${String(found)} is not one this release ` +
  `appends to (it knows 6)`

const existingEventsKeepOne = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      Effect.andThen(
        log.append(at(0), [bound, released]),
        log.append(at(2), [adopted]),
      ),
    )
    expect(yield* versionOf(path)).toBe(1)
  })

const findingsRaiseToTwo = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      Effect.gen(function* () {
        yield* log.append(at(0), [bound])
        expect(yield* versionOf(path)).toBe(1)
        yield* log.append(at(1), [released, findingsRecorded])
        expect(yield* versionOf(path)).toBe(2)
        expect(yield* eventsOf(log)).toEqual([
          [1, bound],
          [2, released],
          [3, findingsRecorded],
        ])
      }),
    )
    expect(yield* versionOf(path)).toBe(2)
  })

const movedAppendKeepsOne = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    const moved = yield* openedOnce(path, (log) =>
      Effect.andThen(
        log.append(at(0), [bound]),
        Effect.flip(log.append(at(0), [findingsRecorded])),
      ),
    )
    expect(moved).toEqual(new PositionMoved({ expected: at(0), actual: at(1) }))
    expect(yield* versionOf(path)).toBe(1)
  })

const failedInsertKeepsOne = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    const failed = yield* openedOnce(path, (log) =>
      Effect.gen(function* () {
        yield* log.append(at(0), [bound])
        yield* rawExec(
          path,
          "CREATE TRIGGER t BEFORE INSERT ON events BEGIN SELECT " +
            "RAISE(ABORT, 'x'); END",
        )
        return yield* Effect.flip(log.append(at(1), [findingsRecorded]))
      }),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(1)
  })

const stampedNewerAfterOpen = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    const events = yield* openedOnce(path, (log) =>
      Effect.gen(function* () {
        yield* log.append(at(0), [bound])
        yield* setVersion(path, knownLogVersion + 1)
        const refused = yield* Effect.flip(log.append(at(1), [released]))
        expect(refused).toEqual(
          new ProjectLogError({ reason: unwritableReason(7) }),
        )
        const raising = yield* Effect.flip(
          log.append(at(1), [findingsRecorded]),
        )
        expect(raising).toEqual(
          new ProjectLogError({ reason: unwritableReason(7) }),
        )
        return yield* eventsOf(log)
      }),
    )
    expect(events).toEqual([[1, bound]])
    expect(yield* versionOf(path)).toBe(7)
  })

const resetToZeroRaised = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      Effect.gen(function* () {
        yield* log.append(at(0), [bound])
        yield* setVersion(path, 0)
        yield* log.append(at(1), [findingsRecorded])
      }),
    )
    expect(yield* versionOf(path)).toBe(2)
  })

const raisedLogReopened = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), [findingsRecorded]))
    const events = yield* openedOnce(path, (log) =>
      Effect.andThen(log.append(at(1), [bound]), eventsOf(log)),
    )
    expect(events).toEqual([
      [1, findingsRecorded],
      [2, bound],
    ])
    expect(yield* versionOf(path)).toBe(2)
  })

describe("project log format raise", () => {
  it.effect(
    "leaves a log at 1 after appending only events v0.1.1 decodes",
    () => withDir(existingEventsKeepOne),
  )
  it.effect(
    "raises a log at 1 to 2 with the append that holds FindingsRecorded",
    () => withDir(findingsRaiseToTwo),
  )
  it.effect(
    "leaves a log at 1 when that append is refused with PositionMoved",
    () => withDir(movedAppendKeepsOne),
  )
  it.effect(
    "rolls the raise back with an insert that fails in the same transaction",
    () => withDir(failedInsertKeepsOne),
  )
  // The body stamps `knownLogVersion + 1`, 7 since format 6 (dogfood-55;
  // 6 from dogfood-22); the title names that version (dogfood-22
  // correction finding 6).
  it.effect(
    "fails an append with ProjectLogError naming 7 when the log was stamped " +
      "7 after the open",
    () => withDir(stampedNewerAfterOpen),
  )
  it.effect("treats a log reset to 0 after the open as 1 and raises it", () =>
    withDir(resetToZeroRaised),
  )
  it.effect(
    "reopens and appends to a log at 2 without changing its version",
    () => withDir(raisedLogReopened),
  )
})
