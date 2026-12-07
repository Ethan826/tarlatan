// Client selection's events and the log's format (dogfood-23 owner ruling
// 3): a batch whose only format-5 member is `ClientChosen`, `ReviewScoped`
// or `GateWaived` raises a log at 1, 2, 3 or 4 to 5 inside its own append,
// every row it inserts already seeing 5; a batch made to fail after its
// first row leaves the rows and the version as they were. Modeled on
// project-log-change.test.ts, whose helpers it shares.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { ProjectLogError } from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  clientChosen,
  gateWaived,
  scopedWhole,
} from "../domain/client-events-fixtures.ts"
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

/** One case: an event's name and batch, and the version it raises from. */
interface Case {
  readonly name: string
  readonly batch: ReadonlyArray<ProjectEvent>
  readonly version: number
}

/** Each family's one format-5 member, after a v0.1 row. */
const families: ReadonlyArray<readonly [string, ProjectEvent]> = [
  ["ClientChosen", clientChosen],
  ["ReviewScoped", scopedWhole],
  ["GateWaived", gateWaived],
]

/** Every family from every version below 5. */
const cases: ReadonlyArray<Case> = Arr.flatMap([1, 2, 3, 4], (version) =>
  Arr.map(families, ([name, event]) => ({
    name,
    batch: [released, event],
    version,
  })),
)

/** A log at `version` with one event, made by the writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

/**
 * A table and a trigger that record, as each event row is inserted, its
 * position and the `user_version` the inserting transaction sees then.
 */
const recordsVersionAtInsert =
  "CREATE TABLE seen (position INTEGER, version INTEGER); " +
  "CREATE TRIGGER s AFTER INSERT ON events BEGIN " +
  "INSERT INTO seen SELECT NEW.position, user_version " +
  "FROM pragma_user_version; END"

/** A trigger that aborts the insert of position 3, the batch's second row. */
const failsAtSecondRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 3 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

/** The rows the trigger recorded. */
const SeenRows = Schema.Array(
  Schema.Struct({ position: Schema.Int, version: Schema.Int }),
)

const raisedInOwnAppend = (testCase: Case, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, testCase.version)
    yield* rawExec(path, recordsVersionAtInsert)
    yield* openedOnce(path, (log) => log.append(at(1), testCase.batch))
    expect(yield* versionOf(path)).toBe(5)
    const seen = yield* Effect.flatMap(
      rawAll(path, "SELECT position, version FROM seen ORDER BY position"),
      Schema.decodeUnknownEffect(SeenRows),
    )
    expect(seen).toEqual([
      { position: 2, version: 5 },
      { position: 3, version: 5 },
    ])
  })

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

/** The two tests of one case. */
const testsOf = (testCase: Case) => {
  const named = `${testCase.name} from ${String(testCase.version)}`
  it.effect(`raises a log to 5 in its own append with ${named}`, () =>
    withDir((dir) => raisedInOwnAppend(testCase, dir)),
  )
  it.effect(`leaves rows and version when ${named} fails`, () =>
    withDir((dir) => rolledBack(testCase, dir)),
  )
}

describe("client selection's events and the log format (dogfood-23)", () => {
  Arr.forEach(cases, testsOf)
})
