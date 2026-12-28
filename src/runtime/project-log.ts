// A project's event log on SQLite (design "Operations, checkpoints and
// recovery": the event store with its conditional append). One table of
// events numbered from 1; an append names the position it read, and runs
// in one `BEGIN IMMEDIATE` transaction that refuses it, writing nothing,
// if another writer appended first. The file's format version is SQLite's
// `user_version` header field (dogfood-5): `open` reads it before it opens
// the file for writing, and again inside a `BEGIN IMMEDIATE` transaction
// that creates the table and stamps a log at 0 with 1, so every open takes
// the write lock briefly; a log stamped newer than `knownLogVersion` (6
// since dogfood-55), or below 0, is refused and left untouched
// (`openWriter` in `sqlite.ts`). A log at 1, 2, 3, 4 or 5 is read and
// appended to as it is. The raise (v0.2.0
// design, "Constraints"; dogfood-17 owner ruling 1; dogfood-20 owner
// ruling 1): an append sets the log to the highest format its batch needs
// (`formatNeeded`) when that is at least 2 and above the log's version,
// inside its own transaction, so the raise commits and rolls back with the
// inserts and never lowers it. Since dogfood-21 a step's batch I and a task
// review's intent append hold `LauncherRecorded`, so the intent raises a
// log at 1, 2 or 3 to 4; the end batch's `StepCostRecorded` needs 4 too.
// Since dogfood-22 `tl change`'s append, which holds `ChangeRecorded` and
// a `SnapshotKept` at `KeptAtChange`, raises a log at 1 to 4 to 5, and a
// release built before dogfood-22, which knows 4, then refuses it. Since
// dogfood-55 an `overrule` whose append holds `FindingOverruledElsewhere`
// raises a log at 1 to 5 to 6, and a release that knows 5 refuses it.
//
// Domain's busy-wait contract (`ProjectLog`: a write that meets another
// writer's lock waits up to the configured busy timeout, then fails with
// `ProjectLogError` "project log busy" and writes nothing) is met by
// setting `PRAGMA busy_timeout` to the configured value on every
// connection the open makes, the read-only version check and the writer
// alike. SQLite documents that behavior: a statement that finds a table
// locked sleeps and retries until at least that many milliseconds have
// passed, then returns SQLITE_BUSY
// (sqlite.org/pragma.html#pragma_busy_timeout,
// sqlite.org/c3ref/busy_timeout.html), which this module maps to "project
// log busy"; an append's `BEGIN IMMEDIATE` meets it before anything is
// written. That documented behavior is the evidence; no test observes the
// wait, since `bun:sqlite` offers no way to see that a write met the lock.
// The tests check that the connection the production open makes carries
// the configured value (read with `busyTimeoutOf` through
// `openProjectLogWith`). Another database would supply its own
// evidence against the Domain contract (dogfood-6f, owner ruling of
// 2026-11-28).
import type { Database } from "bun:sqlite"
import { Effect, Semaphore, String } from "effect"
import type { Scope } from "effect"
import {
  type LoggedEvent,
  type LogPosition,
  type ProjectLog,
  ProjectLogError,
} from "../domain/events.ts"
import {
  knownLogVersion,
  type StoreVersionNewer,
} from "../domain/store-version.ts"
import { appendTx, connectionOf } from "./project-log-append.ts"
import {
  decodeEvent,
  decodeStored,
  toError,
  withDb,
} from "./project-log-codec.ts"
import { type ConnectSqlite, connectSqlite } from "./sqlite-store.ts"
import { openWriter } from "./sqlite-open.ts"
import { transaction } from "./sqlite-transaction.ts"

/** The statements that create the log's table. */
const schemaSql: ReadonlyArray<string> = [
  String.ReducerConcat.combineAll([
    "CREATE TABLE IF NOT EXISTS events ",
    "(position INTEGER PRIMARY KEY, body TEXT NOT NULL)",
  ]),
]

/**
 * Every event after `position` on the connection `db`, in order; a status read
 * uses it too.
 */
export const readFromDb = (db: Database, position: LogPosition) =>
  Effect.gen(function* () {
    const rows = yield* Effect.flatMap(
      withDb(() =>
        db
          .query(
            String.ReducerConcat.combineAll([
              "SELECT position, body FROM events WHERE position > ? ",
              "ORDER BY position",
            ]),
          )
          .all(position),
      ),
      decodeStored,
    )
    return yield* Effect.forEach(rows, ({ position: at, body }) =>
      Effect.map(decodeEvent(body), (event): LoggedEvent => ({
        position: at,
        event,
      })),
    )
  })

/**
 * {@link openProjectLog} with its read-write connection made by `connect`
 * (`ConnectSqlite` in `sqlite.ts`) instead of the production
 * `connectSqlite`; everything else, `busy_timeout` included, is set by the
 * open as in {@link openProjectLog}. Production uses
 * {@link openProjectLog}; a test passes a `connect` that records the
 * connection, to read its busy timeout after the open (dogfood-6f, owner
 * ruling of 2026-11-28).
 */
export const openProjectLogWith =
  (connect: ConnectSqlite) =>
  (
    path: string,
    busyTimeoutMillis: number,
  ): Effect.Effect<
    ProjectLog,
    ProjectLogError | StoreVersionNewer,
    Scope.Scope
  > =>
    Effect.map(
      Effect.acquireRelease(open(connect, path, busyTimeoutMillis), (db) =>
        Effect.sync(() => {
          db.close()
        }),
      ),
      (db) => logOf(db, Semaphore.makeUnsafe(1)),
    )

/**
 * Opens (creating if needed) the project log at `path` for the scope, in
 * WAL mode with `busy_timeout` set to `busyTimeoutMillis` on every
 * connection it makes, and closes it when the scope ends. That is how it
 * meets Domain's busy-wait contract ({@link ProjectLog}): an append that
 * meets another writer's lock waits up to `busyTimeoutMillis`, as SQLite
 * documents for `busy_timeout` (sqlite.org/pragma.html#pragma_busy_timeout,
 * sqlite.org/c3ref/busy_timeout.html), and then fails with
 * `ProjectLogError` ("project log busy") and writes nothing. SQLite's
 * documented behavior is the evidence for the wait; no test observes it.
 * The open takes the write lock briefly, so it can wait up to
 * `busyTimeoutMillis` and then fail with "project log busy". A log at
 * format version 0 (written by v0.1.0) is stamped 1 and a new one is
 * created at 1; the open never writes 2, 3, 4 or 5. A log stamped above
 * `knownLogVersion` (5) by a newer release fails with
 * `StoreVersionNewer`, and one stamped below 0 with `ProjectLogError`;
 * either is left as it was, read and written by nothing. An append raises
 * the log to the highest format its batch needs when that is at least 2
 * and above the log's version (2 for a v0.2 event, 3 for a task review's,
 * 4 for `LauncherRecorded`, which a launch's or task review's intent
 * append holds, and for `StepCostRecorded`, which its end batch holds, 5
 * for `ChangeRecorded` and a `SnapshotKept` at `KeptAtChange`, which `tl
 * change`'s append holds), and fails with `ProjectLogError`, writing
 * nothing, when its transaction reads a version newer than 5 or below 0.
 */
export const openProjectLog: (
  path: string,
  busyTimeoutMillis: number,
) => Effect.Effect<
  ProjectLog,
  ProjectLogError | StoreVersionNewer,
  Scope.Scope
> = openProjectLogWith(connectSqlite)

/**
 * The log over one connection. Appends on the same log queue on a
 * one-permit semaphore, since a connection holds one transaction at a time.
 */
const logOf = (db: Database, lock: Semaphore.Semaphore): ProjectLog => ({
  append: (expected, events) =>
    Semaphore.withPermits(
      lock,
      1,
    )(transaction(connectionOf(db), appendTx(db, expected, events))),
  readFrom: (position) => readFromDb(db, position),
})

/**
 * Opens the log's writer connection in the order of ruling P1
 * (`openWriter` in `sqlite.ts`) with the log's error mapping: a lock
 * timeout is `ProjectLogError` ("project log busy"), as are a refused
 * journal mode and a negative format version, and a newer version is
 * `StoreVersionNewer`.
 */
const open = (
  connect: ConnectSqlite,
  path: string,
  busyTimeoutMillis: number,
) =>
  openWriter<ProjectLogError>({
    path,
    connect,
    knownVersion: knownLogVersion,
    busyTimeoutMillis,
    schemaSql,
    failure: toError,
    refused: (reason) => new ProjectLogError({ reason }),
    connection: connectionOf,
  })
