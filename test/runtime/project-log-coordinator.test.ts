// The coordinator's format (dogfood-20 owner ruling 1): the first batch that
// holds `StepCostRecorded` raises a log at 1, 2 or 3 to 4 inside its own
// append, and a batch that fails after its first row leaves the rows and
// the version as they were, while each row the batch inserts already sees 4
// (finding F7); a log at 4 reads as 4 through the production
// reader, which decodes the event equal to what was appended; and a release
// that knows 3, as v0.3.0's task-review release would, refuses the log as
// newer.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { LogPosition, ProjectLogError } from "../../src/domain/events.ts"
import {
  decideStoreVersion,
  StoreCurrent,
  StoreNewer,
} from "../../src/domain/store-version.ts"
import { openLogReader } from "../../src/runtime/state-read.ts"
import { stepCostRecorded } from "../domain/store-version-fixtures.ts"
import {
  rawAll,
  rawExec,
  setVersion,
  versionOf,
} from "./store-version-fixtures.ts"
import {
  at,
  bound,
  eventsOf,
  logIn,
  openedOnce,
  released,
  withDir,
} from "./project-log-fixtures.ts"
import { busyMillis } from "./state-read-files-fixtures.ts"

/** The log version a release that knows the task review's format reads. */
const taskReviewKnown = 3

/** A log at `version` with one event, made by the writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const stepCostRaisesFrom = (version: number) => (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    expect(yield* versionOf(path)).toBe(version)
    yield* openedOnce(path, (log) =>
      log.append(at(1), [released, stepCostRecorded]),
    )
    expect(yield* versionOf(path)).toBe(4)
  })

/**
 * A trigger that aborts the insert of position 3, the batch's second row, so
 * the append fails after its first row was inserted.
 */
const failsAtSecondRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 3 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

const raiseRolledBack = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 3)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(path, failsAtSecondRow),
        Effect.flip(log.append(at(1), [released, stepCostRecorded])),
      ),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(3)
    expect(yield* openedOnce(path, eventsOf)).toEqual([[1, bound]])
  })

/**
 * A table and a trigger that record, as each event row is inserted, its
 * position and the `user_version` the inserting transaction sees then
 * (SQLite's `pragma_user_version` table-valued function).
 */
const recordsVersionAtInsert =
  "CREATE TABLE seen (position INTEGER, version INTEGER); " +
  "CREATE TRIGGER s AFTER INSERT ON events BEGIN " +
  "INSERT INTO seen SELECT NEW.position, user_version " +
  "FROM pragma_user_version; END"

/** The rows the trigger recorded. */
const SeenRows = Schema.Array(
  Schema.Struct({ position: Schema.Int, version: Schema.Int }),
)

/**
 * Finding F7 of review mxapq7tl-1e2s79: the raise is observed from inside
 * the transaction that inserts the rows. Each row of the batch is inserted
 * while the transaction already sees 4. An append that committed its rows
 * first and raised the version in a separate step afterwards passes the
 * tests that read the final version, and fails here with 3 at each row.
 */
const raisedBeforeRows = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 3)
    yield* rawExec(path, recordsVersionAtInsert)
    yield* openedOnce(path, (log) =>
      log.append(at(1), [released, stepCostRecorded]),
    )
    const seen = yield* Effect.flatMap(
      rawAll(path, "SELECT position, version FROM seen ORDER BY position"),
      Schema.decodeUnknownEffect(SeenRows),
    )
    expect(seen).toEqual([
      { position: 2, version: 4 },
      { position: 3, version: 4 },
    ])
  })

const readBackAtFour = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      log.append(at(0), [bound, stepCostRecorded]),
    )
    const reader = yield* Effect.flatMap(
      openLogReader(path, busyMillis),
      Effect.fromOption,
    )
    expect(reader.version).toBe(4)
    const read = yield* reader.versionedFrom(LogPosition.make(0))
    expect(read.version).toBe(4)
    expect(Arr.map(read.events, (logged) => logged.event)).toEqual([
      bound,
      stepCostRecorded,
    ])
  })

const refusedByTaskReviewRelease = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 3)
    const before = decideStoreVersion(yield* versionOf(path), taskReviewKnown)
    expect(before).toEqual(new StoreCurrent())
    yield* openedOnce(path, (log) => log.append(at(1), [stepCostRecorded]))
    const after = decideStoreVersion(yield* versionOf(path), taskReviewKnown)
    expect(after).toEqual(new StoreNewer({ found: 4 }))
  })

describe("the coordinator's log format (dogfood-20)", () => {
  it.effect("raises a log at 1 to 4 with a step's cost", () =>
    withDir(stepCostRaisesFrom(1)),
  )
  it.effect("raises a log at 2 to 4 with a step's cost", () =>
    withDir(stepCostRaisesFrom(2)),
  )
  it.effect("raises a log at 3 to 4 with a step's cost", () =>
    withDir(stepCostRaisesFrom(3)),
  )
  it.effect(
    "leaves the rows and the version when the append fails after its " +
      "first row",
    () => withDir(raiseRolledBack),
  )
  it.effect(
    "raises the version inside the transaction that inserts the rows",
    () => withDir(raisedBeforeRows),
  )
  it.live("reads a log at 4 as 4 and decodes the cost as appended", () =>
    withDir(readBackAtFour),
  )
  it.effect("is refused as newer, found 4, by a release that knows 3", () =>
    withDir(refusedByTaskReviewRelease),
  )
})
