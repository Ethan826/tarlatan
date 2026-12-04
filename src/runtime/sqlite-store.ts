// What a store tells the writer's open about itself: how it makes its
// connection, its path and known version, its schema and its error
// mapping, with the small helpers the open's steps share. sqlite-open.ts
// runs the steps.
import { Database } from "bun:sqlite"
import { Effect, Schema } from "effect"
import type { TxConnection } from "./sqlite-transaction.ts"

/**
 * Opens a read-write SQLite connection to the database file at `path`,
 * creating the file when it is missing, and nothing more: it sets no
 * pragma. A store's writer open ({@link runtime/sqlite-open!openWriter}) makes
 * its read-write connection through one of these and then sets `busy_timeout`
 * itself, so the value a connection carries is the open's doing, not this
 * function's. Production passes {@link connectSqlite}; a test passes one that
 * calls it and records the connection, so it can read the connection's busy
 * timeout ({@link busyTimeoutOf}) after a production open (dogfood-6f, owner
 * ruling of 2026-11-28).
 */
export type ConnectSqlite = (path: string) => Database

/**
 * The production {@link ConnectSqlite}: `bun:sqlite`'s `Database`, creating the
 * file when missing.
 */
export const connectSqlite: ConnectSqlite = (path) =>
  new Database(path, { create: true })

/** Where a store lives and how its writer opens it. */
export interface StoreLocation {
  /** The store's database file. */
  readonly path: string
  /**
   * Opens the read-write connection to `path`; production passes
   * {@link connectSqlite}.
   */
  readonly connect: ConnectSqlite
  /**
   * The store's own known format version (`knownLedgerVersion` or
   * `knownLogVersion`), which its version reads are decided against. The
   * open never stamps it: an unstamped store is stamped 1.
   */
  readonly knownVersion: number
  /**
   * How long a statement waits for another connection's lock, in milliseconds.
   */
  readonly busyTimeoutMillis: number
}

/**
 * What {@link runtime/sqlite-open!openWriter} needs to know about one store,
 * its own error mapping included.
 */
export interface StoreWriter<E> extends StoreLocation {
  /**
   * The `CREATE ... IF NOT EXISTS` statements (and any seed row) that make the
   * store's tables.
   */
  readonly schemaSql: ReadonlyArray<string>
  /**
   * Maps a thrown SQLite error, or a version row that does not decode, to the
   * store's error.
   */
  readonly failure: (error: unknown) => E
  /**
   * Builds the store's error for a refusal with `reason`: WAL not taken, or a
   * negative version.
   */
  readonly refused: (reason: string) => E
  /** The connection's transaction steps, with the store's error mapping. */
  readonly connection: (db: Database) => TxConnection<E>
}

/** Runs a synchronous SQLite call for `store`, mapping a thrown error. */
export const attempt = <A, E>(store: StoreWriter<E>, use: () => A) =>
  Effect.try({ try: use, catch: store.failure })

/** Closes `db`. */
export const closed = (db: Database) =>
  Effect.sync(() => {
    db.close()
  })

/**
 * The busy timeout, in milliseconds, configured on the open connection
 * `db`, read back with `PRAGMA busy_timeout`, with a thrown error or a row
 * that does not decode mapped by `failure`. It reads and changes nothing
 * else. A test reads it on the connection a store's open made through a
 * recording {@link ConnectSqlite} (`openLedgerWith`, `openProjectLogWith`)
 * to check the value the stores' busy-wait contract rests on (dogfood-6f,
 * owner ruling of 2026-11-28).
 */
export const busyTimeoutOf = <E>(
  db: Database,
  failure: (error: unknown) => E,
): Effect.Effect<number, E> =>
  Effect.map(
    Effect.flatMap(
      Effect.try({
        try: () => db.query("PRAGMA busy_timeout").get(),
        catch: failure,
      }),
      (row) => Effect.mapError(decodeBusyTimeout(row), failure),
    ),
    ({ timeout }) => timeout,
  )

/** Sets `busy_timeout` on `db` for `store`. */
export const timed = <E>(store: StoreWriter<E>, db: Database) =>
  attempt(store, () => {
    db.exec(`PRAGMA busy_timeout=${String(store.busyTimeoutMillis)}`)
  })

/**
 * The row `PRAGMA busy_timeout` returns: the connection's busy timeout, in
 * milliseconds.
 */
const decodeBusyTimeout = Schema.decodeUnknownEffect(
  Schema.Struct({ timeout: Schema.Int }),
)
