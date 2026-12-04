// The shared usage ledger on SQLite (design "Where the ledger lives and
// how instances coordinate"). One database file in WAL mode, one table per
// record kind, and a one-row `ledgerSeq` table. Every write is one
// `BEGIN IMMEDIATE` transaction: SQLite lets one writer hold the lock, so
// each transaction reads the `ledgerSeq` its predecessor committed and seq
// order is commit order across every table. A rolled-back transaction
// leaves no row and no gap. Rows are stored as their Schema encoding in
// JSON; `charges` and `grantCancellations` have a unique key on `grantId`.
// The file's format version is SQLite's `user_version` header field
// (dogfood-5): `open` reads it before it opens the file for writing, and
// again inside the `BEGIN IMMEDIATE` transaction that creates the tables
// and stamps a ledger at 0 with 1; a ledger stamped newer than
// `knownLedgerVersion` (1), or below 0, is refused and left untouched
// (`openWriter` in `sqlite.ts`). The ledger is never raised.
//
// Domain's busy-wait contract (`LedgerStore`: a write that meets another
// writer's lock waits up to the configured busy timeout, then fails with
// `LedgerBusy` and writes nothing) is met by setting
// `PRAGMA busy_timeout` to the configured value on every connection the
// open makes, the read-only version check and the writer alike. SQLite
// documents that behaviour: a statement that finds a table locked sleeps
// and retries until at least that many milliseconds have passed, then
// returns SQLITE_BUSY (sqlite.org/pragma.html#pragma_busy_timeout,
// sqlite.org/c3ref/busy_timeout.html). Every write's `BEGIN IMMEDIATE`
// takes the write lock first, so that is where SQLITE_BUSY meets a write;
// this module maps it to `LedgerBusy`, and the transaction has written
// nothing (a busy error after the lock is taken is `LedgerError`, "lock
// lost inside a transaction", and rolls back). That documented
// behaviour is the evidence; no test observes the wait, since `bun:sqlite`
// offers no way to see that a write met the lock. The tests check that
// the connection the production open makes carries the configured value
// (read with `busyTimeoutOf` through `openLedgerWith`) and
// that a write under a held lock fails with `LedgerBusy` and writes
// nothing. Another database would supply its own evidence against the
// Domain contract (dogfood-6f, owner ruling of 2026-11-28).
import type { Database } from "bun:sqlite"
import { Array as Arr, Effect, pipe, Semaphore } from "effect"
import type { Scope } from "effect"
import {
  type LedgerBusy,
  type LedgerEntry,
  LedgerError,
  type LedgerSnapshot,
  type LedgerStore,
  type LedgerTx,
} from "../domain/ledger.ts"
import {
  knownLedgerVersion,
  type StoreVersionNewer,
} from "../domain/store-version.ts"
import { appendOne } from "./ledger-append.ts"
import {
  busyAsError,
  decodeRow,
  decodeStored,
  toFailure,
  withDb,
} from "./ledger-codec.ts"
import { schemaSql, unionSql } from "./ledger-tables.ts"
import { type ConnectSqlite, connectSqlite } from "./sqlite-store.ts"
import { openWriter } from "./sqlite-open.ts"
import { transaction, type TxConnection } from "./sqlite-transaction.ts"

/**
 * Every stored row, in seq order, in one statement on `db`; a status read uses
 * it too.
 */
export const readAll = (
  db: Database,
): Effect.Effect<LedgerSnapshot, LedgerError | LedgerBusy> =>
  Effect.gen(function* () {
    const stored = yield* Effect.flatMap(
      withDb(() => db.query(unionSql).all()),
      decodeStored,
    )
    const entries = yield* Effect.forEach(stored, ({ seq, body }) =>
      Effect.map(decodeRow(body), (row): LedgerEntry => ({ seq, row })),
    )
    return { entries }
  })

/**
 * {@link openLedger} with its read-write connection made by `connect`
 * (`ConnectSqlite` in `sqlite.ts`) instead of the production
 * `connectSqlite`; everything else, `busy_timeout` included, is set by the
 * open as in {@link openLedger}. Production uses {@link openLedger}; a test
 * passes a `connect` that records the connection, to read its busy timeout
 * after the open (dogfood-6f, owner ruling of 2026-11-28).
 */
export const openLedgerWith =
  (connect: ConnectSqlite) =>
  (
    path: string,
    busyTimeoutMillis: number,
  ): Effect.Effect<
    LedgerStore,
    LedgerError | LedgerBusy | StoreVersionNewer,
    Scope.Scope
  > =>
    Effect.map(
      Effect.acquireRelease(open(connect, path, busyTimeoutMillis), (db) =>
        Effect.sync(() => {
          db.close()
        }),
      ),
      (db) => storeOf(db, Semaphore.makeUnsafe(1)),
    )

/**
 * Opens (creating if needed) the ledger at `path` for the scope, in WAL mode
 * with `busy_timeout` set to `busyTimeoutMillis` on every connection it
 * makes, and closes it when the scope ends. That is how it meets Domain's
 * busy-wait contract ({@link LedgerStore}): a write that meets another
 * writer's lock waits up to `busyTimeoutMillis`, as SQLite documents for
 * `busy_timeout` (sqlite.org/pragma.html#pragma_busy_timeout,
 * sqlite.org/c3ref/busy_timeout.html), and then fails with
 * {@link LedgerBusy} and writes nothing. SQLite's documented behaviour is
 * the evidence for the wait; no test observes it. The open itself takes
 * the write lock briefly, so it can wait as long and fail with
 * {@link LedgerBusy} too. A ledger at
 * format version 0 (written by v0.1.0) is stamped 1 and a new one is
 * created at 1. A ledger stamped by a newer release fails with
 * `StoreVersionNewer`, and one stamped below 0 with {@link LedgerError};
 * either is left as it was, read and written by nothing.
 */
export const openLedger: (
  path: string,
  busyTimeoutMillis: number,
) => Effect.Effect<
  LedgerStore,
  LedgerError | LedgerBusy | StoreVersionNewer,
  Scope.Scope
> = openLedgerWith(connectSqlite)

const txOf = (db: Database): LedgerTx => ({
  read: busyAsError(readAll(db)),
  append: (rows) =>
    pipe(
      Effect.forEach(rows, appendOne(db)),
      busyAsError,
      Effect.map(Arr.getSomes),
    ),
})

/** The connection's transaction steps, with SQLite errors mapped. */
const connectionOf = (
  db: Database,
): TxConnection<LedgerBusy | LedgerError> => ({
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
 * The store over one connection. A connection holds one transaction at a
 * time, so `transact` calls on the same store queue on a one-permit
 * semaphore instead of failing with "cannot start a transaction within a
 * transaction" when their bodies overlap.
 */
const storeOf = (db: Database, lock: Semaphore.Semaphore): LedgerStore => ({
  transact: (body) =>
    Semaphore.withPermits(
      lock,
      1,
    )(transaction(connectionOf(db), body(txOf(db)))),
})

/**
 * Opens the ledger's writer connection in the order of ruling P1
 * (`openWriter` in `sqlite.ts`) with the ledger's error mapping: a lock
 * timeout is {@link LedgerBusy}, a refused journal mode or a negative
 * format version is {@link LedgerError}, and a newer version is
 * `StoreVersionNewer`.
 */
const open = (
  connect: ConnectSqlite,
  path: string,
  busyTimeoutMillis: number,
) =>
  openWriter<LedgerBusy | LedgerError>({
    path,
    connect,
    knownVersion: knownLedgerVersion,
    busyTimeoutMillis,
    schemaSql,
    failure: toFailure,
    refused: (reason) => new LedgerError({ reason }),
    connection: connectionOf,
  })
