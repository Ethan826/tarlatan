// A store's writer connection opened in the order of ruling P1: the
// version checked on a read-only connection, WAL mode and kept WAL files,
// then one `BEGIN IMMEDIATE` transaction that checks the version again,
// creates the tables and stamps an unstamped store.
import { Database } from "bun:sqlite"
import { Array as Arr, Effect, Exit, Match, Option } from "effect"
import { existsSync } from "node:fs"
import {
  firstStoreVersion,
  type StoreVersionDecision,
  type StoreVersionNewer,
} from "../domain/store-version.ts"
import { durabilityRefusal } from "./sqlite-durability.ts"
import { attempt, closed, timed, type StoreWriter } from "./sqlite-store.ts"
import { transaction } from "./sqlite-transaction.ts"
import {
  readStoreVersion,
  refusalFailure,
  usableVersion,
} from "./sqlite-version.ts"
import { keepWalFiles, walRefusal } from "./sqlite-wal.ts"

/**
 * Opens a store's writer connection in the order of ruling P1. (1) When
 * the file exists, its version is read on a read-only connection, and a
 * newer or negative store is refused before anything else. (2) A
 * read-write connection is opened, creating a missing file, with
 * `busy_timeout`, kept WAL files, WAL mode and the durability settings
 * (`synchronous=FULL`, `fullfsync`, `checkpoint_fullfsync`, each read
 * back; dogfood-38 ruling 1). (3) One `BEGIN IMMEDIATE`
 * transaction reads the version again, refuses on that read, creates the
 * tables and stamps a store that read 0. A newer store fails with
 * `StoreVersionNewer`; every other failure is the store's own error, and
 * a lock held past `busy_timeout` at step 3 fails as the store's
 * `failure` maps SQLITE_BUSY. The connection is closed on any failure; on
 * success the caller owns it.
 */
export const openWriter = <E>(
  store: StoreWriter<E>,
): Effect.Effect<Database, E | StoreVersionNewer> =>
  Effect.andThen(
    checkedBeforeWrite(store),
    Effect.flatMap(
      attempt(store, () => store.connect(store.path)),
      preparedOrClosed(store),
    ),
  )

/**
 * Steps 2 and 3 of ruling P1 on the read-write connection `db`, closing it if
 * either fails.
 */
const preparedOrClosed =
  <E>(store: StoreWriter<E>) =>
  (db: Database) =>
    Effect.as(
      Effect.onExit(
        Effect.andThen(
          walTaken(store, db),
          transaction(store.connection(db), preparedInTransaction(store, db)),
        ),
        (exit) => (Exit.isFailure(exit) ? closed(db) : Effect.void),
      ),
      db,
    )

/**
 * Ruling P1, step 3, the body of one `BEGIN IMMEDIATE` transaction: reads
 * the version again and decides on this read, refuses a newer or negative
 * store, creates any missing table and stamps a store that read 0. The
 * read, the decision, the tables and the stamp all run under the write
 * lock, so no other writer can stamp the store between them, and
 * `user_version` is on page 1, so the stamp commits and rolls back with
 * the transaction.
 */
const preparedInTransaction = <E>(store: StoreWriter<E>, db: Database) =>
  Effect.gen(function* () {
    const read = yield* readStoreVersion(db, store.knownVersion, store.failure)
    yield* requireUsable(store, read.decision)
    yield* tablesCreated(store, db)
    yield* stampedIfUnstamped(store, db, read.decision)
  })

/**
 * Stamps the store with Domain's `firstStoreVersion` (1), its format, only
 * when `decision` says it read 0; never with the store's known version
 * (v0.2.0 design, "Constraints"). A store at 1 or above is not written, so
 * opening it commits nothing, and a version a newer release set is never
 * lowered (ruling P1).
 */
const stampedIfUnstamped = <E>(
  store: StoreWriter<E>,
  db: Database,
  decision: StoreVersionDecision,
): Effect.Effect<void, E> =>
  Match.value(decision).pipe(
    Match.tag("StoreUnstamped", () =>
      attempt(store, () => {
        db.exec(`PRAGMA user_version = ${String(firstStoreVersion)}`)
      }),
    ),
    Match.orElse(() => Effect.void),
  )

/**
 * Runs the store's `CREATE ... IF NOT EXISTS` statements; each writes nothing
 * on a store that has its tables.
 */
const tablesCreated = <E>(store: StoreWriter<E>, db: Database) =>
  attempt(store, () => {
    Arr.forEach(store.schemaSql, (sql) => {
      db.exec(sql)
    })
  })

/**
 * Ruling P1, step 2: sets `busy_timeout`, keeps the WAL files on close
 * ({@link keepWalFiles}) and takes WAL mode, then sets and reads back the
 * durability settings ({@link durabilityRefusal}; dogfood-38 ruling 1),
 * refusing when any of them does not take. The journal mode cannot change
 * inside a transaction, so this runs before step 3's; a refusal here
 * begins no transaction, and `preparedOrClosed` closes the connection.
 */
const walTaken = <E>(store: StoreWriter<E>, db: Database) =>
  Effect.flatMap(
    Effect.andThen(
      timed(store, db),
      attempt(store, () => writerRefusal(db)),
    ),
    (refusal) =>
      Option.match(refusal, {
        onNone: () => Effect.void,
        onSome: (reason) => Effect.fail(store.refused(reason)),
      }),
  )

/**
 * Why the new writer `db` cannot be used: the WAL refusal when there is
 * one, otherwise the durability refusal, otherwise none. The durability
 * settings are set only once WAL mode has taken.
 */
const writerRefusal = (db: Database): Option.Option<string> =>
  Option.orElse(walRefusalOf(db), () => durabilityRefusal(db))

/** Keeps the WAL files, takes WAL mode and gives the refusal of either. */
const walRefusalOf = (db: Database): Option.Option<string> => {
  const walKept = keepWalFiles(db)
  return walRefusal(db.query("PRAGMA journal_mode=WAL").get(), walKept)
}

/**
 * Ruling P1, step 1: when the store's file exists, reads its version on a
 * separate read-only connection, closes that connection and refuses a
 * newer or negative store. A refused store therefore never gets a
 * read-write connection: no journal-mode change, no table and no
 * checkpoint on close. A missing file is left to step 2 to create.
 */
const checkedBeforeWrite = <E>(store: StoreWriter<E>) =>
  Effect.suspend(() =>
    existsSync(store.path)
      ? Effect.flatMap(
          Effect.acquireUseRelease(
            attempt(store, () => new Database(store.path, { readonly: true })),
            timedVersion(store),
            closed,
          ),
          (read) => requireUsable(store, read.decision),
        )
      : Effect.void,
  )

/**
 * Sets `busy_timeout` on the read-only connection `db` and reads its version.
 */
const timedVersion =
  <E>(store: StoreWriter<E>) =>
  (db: Database) =>
    Effect.andThen(
      timed(store, db),
      readStoreVersion(db, store.knownVersion, store.failure),
    )

/**
 * Succeeds when `decision` lets `store` be used; otherwise fails as
 * {@link refusalFailure} says.
 */
const requireUsable = <E>(
  store: StoreWriter<E>,
  decision: StoreVersionDecision,
) =>
  Effect.mapError(
    Effect.fromResult(usableVersion(decision)),
    refusalFailure(store.path, store.knownVersion, store.refused),
  )
