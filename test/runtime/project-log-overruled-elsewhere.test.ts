// The finding ledger's overrule in a real SQLite log (dogfood-55, fact 8):
// `overrule`'s batch outside a correction, `[RulingAdded,
// FindingOverruledElsewhere]`, raises a log at 1, 2, 3, 4 or 5 to 6 in its
// own append, each row it inserts already seeing 6 (a trigger records the
// version at each insert), and a batch made to fail at its second row, the
// overrule, leaves the version and both rows as they were. A version
// raised at the open, left at 5, or stamped in a transaction of its own
// fails here. A log at 6 reopened through the production reader reads as
// 6, decodes the event as appended, and is refused as newer by a release
// that knows 5, such as dogfood-54's. The batch an overrule during a
// correction appends, `[RulingAdded, FindingOverruled]`, still raises a
// log at 1 to 2 at most.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  FindingOverruled,
  LogPosition,
  ProjectLogError,
  RulingAdded,
} from "../../src/domain/events.ts"
import { OpId, RulingId } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  decideStoreVersion,
  StoreNewer,
} from "../../src/domain/store-version.ts"
import { openLogReader } from "../../src/runtime/state-read.ts"
import { overruledElsewhere } from "../domain/store-version-fixtures.ts"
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

/** The log version a release that knows format 5 knows (dogfood-54's). */
const dogfood54Known = 5

/** The versions a log is raised from. */
const olderVersions = [1, 2, 3, 4, 5]

/** The ruling an overrule appends first, in its batch. */
const ruling = new RulingAdded({
  sessionId: SessionId.make("s-1"),
  rulingId: RulingId.make("R1"),
  text: "Finding F2 of review op-2 is overruled: fixed (the finding: x)",
  supersedes: Option.none(),
})

/** `overrule`'s batch outside a correction. */
const elsewhereBatch = [ruling, overruledElsewhere]

/** `overrule`'s batch during a correction, as before dogfood-55. */
const awaitedBatch = [
  ruling,
  new FindingOverruled({
    sessionId: SessionId.make("s-1"),
    reviewOpId: OpId.make("op-2"),
    findingId: "F2",
    rulingId: RulingId.make("R1"),
    note: "Not a defect.",
  }),
]

/** A log at `version` with one event, made by the writer and then stamped. */
const logAt = (path: string, version: number) =>
  Effect.andThen(
    openedOnce(path, (log) => log.append(at(0), [bound])),
    setVersion(path, version),
  )

const raisesFrom = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    expect(yield* versionOf(path)).toBe(version)
    yield* openedOnce(path, () => Effect.void)
    expect(yield* versionOf(path)).toBe(version)
    yield* openedOnce(path, (log) => log.append(at(1), elsewhereBatch))
    expect(yield* versionOf(path)).toBe(6)
    expect(yield* openedOnce(path, eventsOf)).toEqual([
      [1, bound],
      [2, ruling],
      [3, overruledElsewhere],
    ])
  })

/** A trigger that aborts the insert of position 3, the overrule's row. */
const failsAtSecondRow =
  "CREATE TRIGGER t BEFORE INSERT ON events WHEN NEW.position = 3 " +
  "BEGIN SELECT RAISE(ABORT, 'x'); END"

const rolledBack = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    const failed = yield* openedOnce(path, (log) =>
      Effect.andThen(
        rawExec(path, failsAtSecondRow),
        Effect.flip(log.append(at(1), elsewhereBatch)),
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

/** The query of the rows the trigger recorded, in position order. */
const seenQuery = "SELECT position, version FROM seen ORDER BY position"

const raisedBeforeRows = (version: number, dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, version)
    yield* rawExec(path, recordsVersionAtInsert)
    yield* openedOnce(path, (log) => log.append(at(1), elsewhereBatch))
    const seen = yield* Effect.flatMap(
      rawAll(path, seenQuery),
      Schema.decodeUnknownEffect(SeenRows),
    )
    expect(seen).toEqual([
      { position: 2, version: 6 },
      { position: 3, version: 6 },
    ])
  })

const awaitedStaysAtTwo = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* logAt(path, 1)
    yield* openedOnce(path, (log) => log.append(at(1), awaitedBatch))
    expect(yield* versionOf(path)).toBe(2)
    yield* setVersion(path, 5)
    yield* openedOnce(path, (log) => log.append(at(3), awaitedBatch))
    expect(yield* versionOf(path)).toBe(5)
  })

const readBackAtSix = (dir: string) =>
  Effect.gen(function* () {
    const path = logIn(dir)
    yield* openedOnce(path, (log) =>
      log.append(at(0), [bound, ...elsewhereBatch]),
    )
    const reader = yield* Effect.flatMap(
      openLogReader(path, busyMillis),
      Effect.fromOption,
    )
    expect(reader.version).toBe(6)
    const read = yield* reader.versionedFrom(LogPosition.make(0))
    expect(read.version).toBe(6)
    expect(Arr.map(read.events, (logged) => logged.event)).toEqual([
      bound,
      ...elsewhereBatch,
    ])
    const decided = decideStoreVersion(read.version, dogfood54Known)
    expect(decided).toEqual(new StoreNewer({ found: 6 }))
  })

/** The three tests from one version. */
const testsFrom = (version: number) => {
  const from = String(version)
  it.effect(`raises a log at ${from} to 6`, () =>
    withDir((dir) => raisesFrom(version, dir)),
  )
  it.effect(`sees 6 at each insert from ${from}`, () =>
    withDir((dir) => raisedBeforeRows(version, dir)),
  )
  it.effect(`leaves a log at ${from} when the batch fails`, () =>
    withDir((dir) => rolledBack(version, dir)),
  )
}

describe("the finding ledger's overrule in the log (dogfood-55)", () => {
  Arr.forEach(olderVersions, testsFrom)
  it.effect("leaves an overrule during a correction at format 2", () =>
    withDir(awaitedStaysAtTwo),
  )
  it.live("reads a log at 6 as 6, and one that knows 5 refuses it", () =>
    withDir(readBackAtSix),
  )
})
