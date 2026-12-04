// One versioned read of a store in a deferred read transaction: the
// version and, when Domain's decision allows, the rows, from one snapshot,
// queued on the reader's one-permit semaphore. state-read.ts builds the
// log and ledger readers on it.
import type { Database } from "bun:sqlite"
import { Effect, Result, Semaphore } from "effect"
import type {
  StoreVersionNewer,
  StoreVersionRefusal,
} from "../domain/store-version.ts"
import {
  readStoreVersion,
  refusalFailure,
  type StoreVersionRead,
  usableVersion,
} from "./sqlite-version.ts"
import { transaction, type TxConnection } from "./sqlite-transaction.ts"
import type { VersionedRead } from "./state-read-types.ts"

/**
 * Reads the store's version and, when Domain's decision on it allows,
 * `rows`, in one deferred read transaction on `db`, so both come from one
 * snapshot (review finding F6). The decision is made on this read, against
 * the store's known version `known`, not on the open's: every usable
 * version is a format this release reads, so a store another connection
 * stamped from 0 to 1, or a log raised from 1 to 2, since the open reads
 * normally, and one stamped newer or below 0 since then is refused as a
 * value before any row is read. The whole transaction holds `lock`'s one
 * permit, so concurrent reads on the one connection queue instead of
 * failing with "cannot start a transaction within a transaction" (review
 * finding F8).
 */
export const versionedRead = <A, E>(
  db: Database,
  lock: Semaphore.Semaphore,
  known: number,
  failure: (error: unknown) => E,
  rows: Effect.Effect<A, E>,
): Effect.Effect<VersionedRead<A>, E> =>
  Semaphore.withPermits(
    lock,
    1,
  )(
    transaction(
      readConnection(db, failure),
      Effect.flatMap(readStoreVersion(db, known, failure), (read) =>
        rowsIfUsable(read, rows),
      ),
    ),
  )

/**
 * The rows of a versioned read, or its refusal as a failure:
 * `StoreVersionNewer`, carrying the store's known version `known`, for a
 * newer store, and the store's own error, built by `refused`, for one
 * below 0 (owner ruling P2).
 */
export const rowsOrFailure =
  <A, E>(path: string, known: number, refused: (reason: string) => E) =>
  (versioned: VersionedRead<A>): Effect.Effect<A, E | StoreVersionNewer> =>
    Effect.mapError(
      Effect.fromResult(versioned.rows),
      refusalFailure(path, known, refused),
    )

/** A read refused for its version: the version found, and no rows. */
export const refusedRead = <A>(
  refusal: StoreVersionRefusal,
): VersionedRead<A> => ({
  version: refusal.found,
  rows: Result.fail(refusal),
})

/**
 * Reads `rows` when the decision in `read` allows; otherwise gives the refusal
 * and reads nothing.
 */
const rowsIfUsable = <A, E>(
  read: StoreVersionRead,
  rows: Effect.Effect<A, E>,
): Effect.Effect<VersionedRead<A>, E> =>
  Result.match(usableVersion(read.decision), {
    onSuccess: () => Effect.map(rows, (found) => readRows(read.version, found)),
    onFailure: (refusal) => Effect.succeed(refusedRead<A>(refusal)),
  })

/** A read whose snapshot's header read `version` and which read `rows`. */
const readRows = <A>(version: number, rows: A): VersionedRead<A> => ({
  version,
  rows: Result.succeed(rows),
})

/**
 * A read transaction's steps on `db`: `BEGIN` (deferred), which takes no
 * write lock, with thrown errors mapped by `failure`. SQLite starts the
 * snapshot at the transaction's first read.
 */
const readConnection = <E>(
  db: Database,
  failure: (error: unknown) => E,
): TxConnection<E> => ({
  begin: attempt(failure, () => {
    db.exec("BEGIN")
  }),
  commit: attempt(failure, () => {
    db.exec("COMMIT")
  }),
  rollback: attempt(failure, () => {
    db.exec("ROLLBACK")
  }),
  active: attempt(failure, () => db.inTransaction),
})

/** Runs a synchronous SQLite call, mapping a thrown error with `failure`. */
const attempt = <A, E>(failure: (error: unknown) => E, use: () => A) =>
  Effect.try({ try: use, catch: failure })
