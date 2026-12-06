// The launcher record's format (dogfood-21 owner ruling 3): a batch I that
// holds `LauncherRecorded` after its `Intended` raises a log at 1, 2 or 3
// to 4 inside its own append, each row of it inserted while the
// transaction already sees 4, from 1, 2 and 3 alike (dogfood-22 ruling
// 13); an append that fails after its first row
// leaves the rows and the version as they were; and a log at 4 holding the
// event with and without `startedAt`, reopened through the production
// reader, decodes both equal to what was appended.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { LogPosition, ProjectLogError } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { LauncherRecorded } from "../../src/domain/launcher.ts"
import { openLogReader } from "../../src/runtime/state-read.ts"
import { intended } from "../features/session-fixtures.ts"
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
  withDir,
} from "./project-log-fixtures.ts"
import { busyMillis } from "./state-read-files-fixtures.ts"

/** The intent of attempt 1, op `op-1`. */
const intent = intended(1)

/** The launcher of `op-1`, its start recorded. */
const withStart = new LauncherRecorded({
  opId: OpId.make("op-1"),
  pid: 4242,
  startedAt: Option.some(1_796_289_302),
})

/** The launcher of `op-1`, its start not recorded. */
const withoutStart = new LauncherRecorded({
  opId: OpId.make("op-1"),
  pid: 4242,
  startedAt: Option.none(),
})

/** A log at `version` with one event, made by the writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const launcherRaisesFrom = (version: number) => (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    expect(yield* versionOf(path)).toBe(version)
    yield* openedOnce(path, (log) => log.append(at(1), [intent, withStart]))
    expect(yield* versionOf(path)).toBe(4)
  })

/** A trigger that aborts the insert of position 3, the batch's second row. */
const failsAtSecondRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 3 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

const raiseRolledBack = (version: number) => (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(path, failsAtSecondRow),
        Effect.flip(log.append(at(1), [intent, withStart])),
      ),
    )
    expect(failed).toEqual(new ProjectLogError({ reason: "x" }))
    expect(yield* versionOf(path)).toBe(version)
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

const raisedBeforeRows = (version: number) => (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    yield* rawExec(path, recordsVersionAtInsert)
    yield* openedOnce(path, (log) => log.append(at(1), [intent, withStart]))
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
      log.append(at(0), [intent, withStart, withoutStart]),
    )
    const reader = yield* Effect.flatMap(
      openLogReader(path, busyMillis),
      Effect.fromOption,
    )
    const read = yield* reader.versionedFrom(LogPosition.make(0))
    expect(read.version).toBe(4)
    expect(Arr.map(read.events, (logged) => logged.event)).toEqual([
      intent,
      withStart,
      withoutStart,
    ])
  })

describe("the launcher record's log format (dogfood-21)", () => {
  it.effect("raises a log at 1 to 4 with a batch I", () =>
    withDir(launcherRaisesFrom(1)),
  )
  it.effect("raises a log at 2 to 4 with a batch I", () =>
    withDir(launcherRaisesFrom(2)),
  )
  it.effect("raises a log at 3 to 4 with a batch I", () =>
    withDir(launcherRaisesFrom(3)),
  )
  it.effect("leaves rows and a version of 1 when the append fails", () =>
    withDir(raiseRolledBack(1)),
  )
  it.effect("leaves rows and a version of 2 when the append fails", () =>
    withDir(raiseRolledBack(2)),
  )
  it.effect("leaves rows and a version of 3 when the append fails", () =>
    withDir(raiseRolledBack(3)),
  )
  it.effect("raises the version inside the inserting transaction", () =>
    withDir(raisedBeforeRows(3)),
  )
  it.effect("raises from 1 inside the inserting transaction", () =>
    withDir(raisedBeforeRows(1)),
  )
  it.effect("raises from 2 inside the inserting transaction", () =>
    withDir(raisedBeforeRows(2)),
  )
  it.live("decodes the event with and without its start as appended", () =>
    withDir(readBackAtFour),
  )
})
