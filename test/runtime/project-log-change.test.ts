// The shared session record's format (dogfood-22 owner ruling 1), in two
// batch families: one whose only format-5 member is `ChangeRecorded`, one
// whose only one is `SnapshotKept(KeptAtChange)`, so neither event masks the
// other's classification. Each raises a log at 1, 2, 3 or 4 to 5 inside its
// own append, every row it inserts already seeing 5 (a trigger records the
// version at each insert); a batch made to fail after its first row leaves
// the rows and the version as they were; a `SnapshotKept(KeptAtEnd)` alone
// raises to 2 at most; and a log at 5, reopened through the production
// reader, reads as 5, decodes both events equal to what was appended, and
// is refused as newer by the dogfood-21 build's decision (F6).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { LogPosition, ProjectLogError } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  decideStoreVersion,
  StoreNewer,
} from "../../src/domain/store-version.ts"
import { openLogReader } from "../../src/runtime/state-read.ts"
import {
  changeRecorded,
  keptAtChange,
  keptAtEnd,
} from "../domain/change-fixtures.ts"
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

/** The log version the dogfood-21 build (c2beb7d) knows. */
const dogfood21Known = 4

/** One case: a family's name and batch, and the version it raises from. */
interface Case {
  readonly name: string
  readonly batch: ReadonlyArray<ProjectEvent>
  readonly version: number
}

/** The versions a log is raised from. */
const olderVersions = [1, 2, 3, 4]

/** Both families from `version`: each batch's one format-5 member. */
const casesFrom = (version: number): ReadonlyArray<Case> => [
  { name: "ChangeRecorded", batch: [released, changeRecorded], version },
  { name: "KeptAtChange", batch: [released, keptAtChange], version },
]

/** Every family from every older version. */
const cases = Arr.flatMap(olderVersions, casesFrom)

/** A log at `version` with one event, made by the writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const raisesFrom = (testCase: Case, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, testCase.version)
    expect(yield* versionOf(path)).toBe(testCase.version)
    yield* openedOnce(path, (log) => log.append(at(1), testCase.batch))
    expect(yield* versionOf(path)).toBe(5)
  })

/** A trigger that aborts the insert of position 3, the batch's second row. */
const failsAtSecondRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 3 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

const rolledBack = (testCase: Case, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, testCase.version)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(path, failsAtSecondRow),
        Effect.flip(log.append(at(1), testCase.batch)),
      ),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(testCase.version)
    expect(yield* openedOnce(path, eventsOf)).toEqual([[1, bound]])
  })

/**
 * A table and a trigger that record, as each event row is inserted, its
 * position and the `user_version` the inserting transaction sees then.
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

/** The query of the rows the trigger recorded, in position order. */
const seenQuery = "SELECT position, version FROM seen ORDER BY position"

const raisedBeforeRows = (testCase: Case, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, testCase.version)
    yield* rawExec(path, recordsVersionAtInsert)
    yield* openedOnce(path, (log) => log.append(at(1), testCase.batch))
    const seen = yield* Effect.flatMap(
      rawAll(path, seenQuery),
      Schema.decodeUnknownEffect(SeenRows),
    )
    expect(seen).toEqual([
      { position: 2, version: 5 },
      { position: 3, version: 5 },
    ])
  })

const endKeptStaysAtTwo = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 1)
    yield* openedOnce(path, (log) => log.append(at(1), [released, keptAtEnd]))
    expect(yield* versionOf(path)).toBe(2)
    yield* openedOnce(path, (log) => log.append(at(3), [keptAtEnd]))
    expect(yield* versionOf(path)).toBe(2)
  })

/** The events of a log at 5: a v0.1 row, the kept change and the change. */
const atFive = [bound, keptAtChange, changeRecorded]

const readBackAtFive = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) => log.append(at(0), atFive))
    const reader = yield* Effect.flatMap(
      openLogReader(path, busyMillis),
      Effect.fromOption,
    )
    expect(reader.version).toBe(5)
    const read = yield* reader.versionedFrom(LogPosition.make(0))
    expect(read.version).toBe(5)
    expect(Arr.map(read.events, (logged) => logged.event)).toEqual(atFive)
    const decided = decideStoreVersion(read.version, dogfood21Known)
    expect(decided).toEqual(new StoreNewer({ found: 5 }))
  })

/** The three tests of one case. */
const testsOf = (testCase: Case) => {
  const named = `${testCase.name} from ${String(testCase.version)}`
  it.effect(`raises a log to 5 with ${named}`, () =>
    withDir((dir) => raisesFrom(testCase, dir)),
  )
  it.effect(`sees 5 at each insert with ${named}`, () =>
    withDir((dir) => raisedBeforeRows(testCase, dir)),
  )
  it.effect(`leaves rows and version when ${named} fails`, () =>
    withDir((dir) => rolledBack(testCase, dir)),
  )
}

describe("the shared session record's log format (dogfood-22)", () => {
  Arr.forEach(cases, testsOf)
  it.effect("raises a log to 2 at most with a kept end alone", () =>
    withDir(endKeptStaysAtTwo),
  )
  it.live("reads a log at 5 as 5 and decodes both events as appended", () =>
    withDir(readBackAtFive),
  )
})
