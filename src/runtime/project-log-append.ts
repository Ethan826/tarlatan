// The project log's conditional append: the body of one `BEGIN IMMEDIATE`
// transaction that checks the position, applies the version step (the
// raise) and inserts the encoded events. It stands apart from the open and
// the read in project-log.ts.
import type { Database } from "bun:sqlite"
import { Array as Arr, Effect, Match, Option, String as Str } from "effect"
import {
  LogPosition,
  PositionMoved,
  ProjectLogError,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { knownLogVersion } from "../domain/store-version.ts"
import {
  batchFormat,
  type LogFormat,
  raisedLogVersion,
} from "../domain/log-format.ts"
import {
  decodeLast,
  encodeEvent,
  toError,
  withDb,
} from "./project-log-codec.ts"
import { readStoreVersion, type StoreVersionRead } from "./sqlite-version.ts"
import { type TxConnection } from "./sqlite-transaction.ts"

/**
 * The body of one append's `BEGIN IMMEDIATE` transaction: encodes the
 * events, refuses with `PositionMoved` unless the log is at `expected`,
 * reads the version and takes `versionStep` on it (the raise), then
 * inserts. The raise and the inserts commit or roll back together, since
 * `user_version` is on page 1.
 */
export const appendTx = (
  db: Database,
  expected: LogPosition,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.gen(function* () {
    const bodies = yield* Effect.forEach(events, encodeEvent)
    yield* requireAt(yield* lastPosition(db), expected)
    yield* versionStep(
      db,
      events,
      yield* readStoreVersion(db, knownLogVersion, toError),
    )
    return yield* insertAfter(db, expected, bodies)
  })

/** The connection's transaction steps, with SQLite errors mapped. */
export const connectionOf = (db: Database): TxConnection<ProjectLogError> => ({
  begin: withDb(() => {
    db.exec("BEGIN IMMEDIATE")
  }),
  commit: withDb(() => {
    db.exec("COMMIT")
  }),
  rollback: withDb(() => {
    db.exec("ROLLBACK")
  }),
  active: withDb(() => db.inTransaction),
})

/**
 * The log's version step inside the append's transaction, on the version
 * `read` there (dogfood-17 owner ruling 1): a log at 0 (only after a raw
 * reset), 1, 2, 3 or {@link knownLogVersion} is raised to the highest format
 * its batch needs ({@link batchFormat}) when that is at least 2 and above
 * the version read, and is left as it is otherwise, so no append lowers
 * it; a newer or negative one fails the append with
 * {@link unwritableVersion}.
 */
const versionStep = (
  db: Database,
  events: ReadonlyArray<ProjectEvent>,
  read: StoreVersionRead,
): Effect.Effect<void, ProjectLogError> =>
  Match.value(read.decision).pipe(
    Match.withReturnType<Effect.Effect<void, ProjectLogError>>(),
    Match.tag("StoreUnstamped", "StoreOlderReadable", "StoreCurrent", () =>
      raisedFor(db, events, read.version),
    ),
    Match.tag("StoreNewer", "StoreVersionInvalid", () =>
      Effect.fail(unwritableVersion(read.version)),
    ),
    Match.exhaustive,
  )

/**
 * The append's refusal when the version its transaction read, `found`, is
 * newer than {@link knownLogVersion} or below 0: another connection
 * stamped the log after this one opened it. Nothing is written.
 */
const unwritableVersion = (found: number) =>
  new ProjectLogError({
    reason: Str.ReducerConcat.combineAll([
      `project log format version ${String(found)} is not one this `,
      `release appends to (it knows ${String(knownLogVersion)})`,
    ]),
  })

/**
 * Raises the log read at `present` to the format `events` need when
 * Domain's {@link raisedLogVersion} says so, and does nothing otherwise.
 */
const raisedFor = (
  db: Database,
  events: ReadonlyArray<ProjectEvent>,
  present: number,
) =>
  Option.match(raisedLogVersion(present, batchFormat(events)), {
    onNone: () => Effect.void,
    onSome: (version) => raised(db, version),
  })

/**
 * Sets the log's `user_version` to `version`, the batch's format, inside the
 * caller's transaction.
 */
const raised = (db: Database, version: LogFormat) =>
  withDb(() => {
    db.exec(`PRAGMA user_version = ${String(version)}`)
  })

/** Inserts the encoded events after `from` and returns the new position. */
const insertAfter = (
  db: Database,
  from: LogPosition,
  bodies: ReadonlyArray<string>,
) =>
  withDb(() => {
    Arr.forEach(bodies, (body, offset) => {
      db.query("INSERT INTO events (position, body) VALUES (?, ?)").run(
        from + offset + 1,
        body,
      )
    })
    return LogPosition.make(from + Arr.length(bodies))
  })

/** Fails with PositionMoved unless the log is at `expected`. */
const requireAt = (actual: LogPosition, expected: LogPosition) =>
  actual === expected
    ? Effect.void
    : Effect.fail(new PositionMoved({ expected, actual }))

/** The position of the last event written (0 for an empty log). */
const lastPosition = (db: Database) =>
  Effect.map(
    Effect.flatMap(
      withDb(() =>
        db.query("SELECT COALESCE(MAX(position), 0) AS last FROM events").get(),
      ),
      decodeLast,
    ),
    ({ last }) => last,
  )
