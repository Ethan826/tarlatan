// Read-only access to a project's stores for `status` (plan "Commands and
// their prerequisites": status never takes the lock and never writes;
// review item B11). A store whose file is missing is none, and nothing is
// created: the files are opened read-only and only when present. Each
// open reads the store's format version, SQLite's `user_version` header
// field (dogfood-5), and stamps nothing: a reader exposes the version as
// read, so 0 means a store v0.1.0 wrote that no writer has opened since.
// Each store is decided against its own known version (the log 3, the
// ledger 1). A store stamped newer than that, or below 0, fails the open,
// so none of its rows is read. Each read of rows runs inside a
// deferred read transaction, which never takes the write lock, so it is a
// consistent snapshot while another connection writes (WAL readers do not
// block writers, sqlite.org/wal.html). Its first statement reads the
// version again, and Domain's decision on that read governs the read
// (review finding F6). At any usable version (0, an older readable one
// such as a log at 1, or the known one), the rows are read; a
// store stamped newer or below 0 since the open is refused as at the open,
// before any row is read. So the rows and the version come from one
// snapshot, and `openLedgerReading` gives status that version with the
// rows or the refusal as a value. As in every WAL reader, SQLite records
// the reader's mark in the shared-memory index (`-shm`); the database and
// its WAL file are not written. No file is created either, because every
// writer keeps the WAL and `-shm` files when it closes (`keepWalFiles` in
// `sqlite.ts`). A reader's one connection holds one transaction at a time,
// so each reader's reads queue on a one-permit semaphore made at the open,
// as the writers' transactions do (review finding F8).
import type { Database } from "bun:sqlite"
import { Effect, Option, Result, Semaphore } from "effect"
import type { Scope } from "effect"
import {
  type LoggedEvent,
  type LogPosition,
  type ProjectLogError,
} from "../domain/events.ts"
import type {
  LedgerBusy,
  LedgerError,
  LedgerSnapshot,
} from "../domain/ledger.ts"
import {
  knownLedgerVersion,
  knownLogVersion,
  type StoreVersionNewer,
} from "../domain/store-version.ts"
import { readAll } from "./ledger-sqlite.ts"
import { readFromDb } from "./project-log.ts"
import {
  ledgerFailure,
  ledgerRefused,
  logFailure,
  logRefused,
} from "./state-read-failures.ts"
import { presentOpen, refusedAsFailure } from "./state-read-open.ts"
import {
  refusedRead,
  rowsOrFailure,
  versionedRead,
} from "./state-read-snapshot.ts"
import type {
  LedgerReader,
  LogReader,
  ReaderOpening,
  VersionedEvents,
  VersionedRead,
} from "./state-read-types.ts"

export type {
  LedgerReader,
  LogReader,
  ReaderOpening,
  VersionedEvents,
  VersionedRead,
} from "./state-read-types.ts"

/**
 * Opens the project log at `path` read-only for the scope, or gives none
 * when no file is there; creates nothing and stamps nothing. A log stamped
 * newer than `knownLogVersion` (3 since dogfood-17) fails with
 * `StoreVersionNewer`, and one stamped below 0 with `ProjectLogError`,
 * before any event is read; a log at 1 or 2 is read as it is.
 */
export const openLogReader = (
  path: string,
  busyTimeoutMillis: number,
): Effect.Effect<
  Option.Option<LogReader>,
  ProjectLogError | StoreVersionNewer,
  Scope.Scope
> =>
  Effect.flatMap(
    presentOpen(
      path,
      busyTimeoutMillis,
      knownLogVersion,
      logFailure,
      logReader(path),
    ),
    refusedAsFailure(path, knownLogVersion, logRefused),
  )

/**
 * Opens the ledger at `path` read-only for the scope, or gives none when
 * no file is there; creates nothing, stamps nothing and never takes the
 * write lock. A ledger stamped newer than `knownLedgerVersion` (1) fails
 * with `StoreVersionNewer`, and one stamped below 0 with `LedgerError`,
 * before any row is read.
 */
export const openLedgerReader = (
  path: string,
  busyTimeoutMillis: number,
): Effect.Effect<
  Option.Option<LedgerReader>,
  LedgerError | LedgerBusy | StoreVersionNewer,
  Scope.Scope
> =>
  Effect.flatMap(
    presentOpen(
      path,
      busyTimeoutMillis,
      knownLedgerVersion,
      ledgerFailure,
      ledgerReader(path),
    ),
    refusedAsFailure(path, knownLedgerVersion, ledgerRefused),
  )

/**
 * Opens the ledger at `path` read-only for the scope and reads it once, as
 * {@link LedgerReader.snapshot} does; none when no file is there. Creates
 * nothing, stamps nothing and never takes the write lock. A ledger whose
 * version refuses it, at the open or in the read's snapshot, gives the
 * version found and the refusal as a value, and none of its rows is read;
 * status reports it as a finding (owner ruling P6, review finding F6).
 */
export const openLedgerReading = (
  path: string,
  busyTimeoutMillis: number,
): Effect.Effect<
  Option.Option<VersionedRead<LedgerSnapshot>>,
  LedgerError | LedgerBusy,
  Scope.Scope
> =>
  Effect.flatMap(
    presentOpen(
      path,
      busyTimeoutMillis,
      knownLedgerVersion,
      ledgerFailure,
      ledgerReader(path),
    ),
    (opened) => Effect.transposeOption(Option.map(opened, snapshotOrRefusal)),
  )

/**
 * The ledger's one read when the open accepted it, or the open's refusal with
 * the version it found.
 */
const snapshotOrRefusal = (
  opening: ReaderOpening<LedgerReader>,
): Effect.Effect<VersionedRead<LedgerSnapshot>, LedgerError | LedgerBusy> =>
  Result.match(opening, {
    onSuccess: (reader) => reader.snapshot,
    onFailure: (refusal) =>
      Effect.succeed(refusedRead<LedgerSnapshot>(refusal)),
  })

/**
 * The reader of the log at `path` over `db`, which the open read at
 * `version`. Its reads queue on one semaphore (review finding F8).
 */
const logReader =
  (path: string) =>
  (db: Database, version: number): LogReader => {
    const lock = Semaphore.makeUnsafe(1)
    const versionedFrom = (position: LogPosition) =>
      Effect.flatMap(
        versionedRead(
          db,
          lock,
          knownLogVersion,
          logFailure,
          readFromDb(db, position),
        ),
        eventsOrFailure(path),
      )
    return {
      version,
      versionedFrom,
      readFrom: (position: LogPosition) =>
        Effect.map(versionedFrom(position), (read) => read.events),
    }
  }

/**
 * The events of a versioned read of the log at `path` with their version, or
 * its refusal as a failure.
 */
const eventsOrFailure =
  (path: string) =>
  (
    versioned: VersionedRead<ReadonlyArray<LoggedEvent>>,
  ): Effect.Effect<VersionedEvents, ProjectLogError | StoreVersionNewer> =>
    Effect.map(
      rowsOrFailure<ReadonlyArray<LoggedEvent>, ProjectLogError>(
        path,
        knownLogVersion,
        logRefused,
      )(versioned),
      (events): VersionedEvents => ({ version: versioned.version, events }),
    )

/**
 * The reader of the ledger at `path` over `db`, which the open read at
 * `version`. Its reads queue on one semaphore (review finding F8).
 */
const ledgerReader =
  (path: string) =>
  (db: Database, version: number): LedgerReader => {
    const lock = Semaphore.makeUnsafe(1)
    const snapshot = versionedRead(
      db,
      lock,
      knownLedgerVersion,
      ledgerFailure,
      readAll(db),
    )
    return {
      version,
      snapshot,
      read: Effect.flatMap(
        snapshot,
        rowsOrFailure<LedgerSnapshot, LedgerError | LedgerBusy>(
          path,
          knownLedgerVersion,
          ledgerRefused,
        ),
      ),
    }
  }
