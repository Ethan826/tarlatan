// Opening a store's file for reading: present or not, read-only with
// `busy_timeout` set, its version read and decided, and a refusal turned
// into the open's failure. state-read.ts gives it the store's own readers.
import { Database } from "bun:sqlite"
import { Effect, Option, Result } from "effect"
import type { Scope } from "effect"
import { existsSync } from "node:fs"
import type { StoreVersionNewer } from "../domain/store-version.ts"
import {
  readStoreVersion,
  refusalFailure,
  usableVersion,
} from "./sqlite-version.ts"
import type { ReaderOpening } from "./state-read-types.ts"

/**
 * Opens the database at `path` read-only with `busy_timeout` set, closes
 * it when the scope ends, reads its format version, decides on it against
 * the store's known version `known` and, when the version allows, builds
 * `reader` over it with that version; none, with nothing opened, when no
 * file is at `path`. A refusing version gives its decision, and `reader`
 * is never built, so no row is read.
 */
export const presentOpen = <A, E>(
  path: string,
  busyTimeoutMillis: number,
  known: number,
  failure: (error: unknown) => E,
  reader: (db: Database, version: number) => A,
): Effect.Effect<Option.Option<ReaderOpening<A>>, E, Scope.Scope> =>
  Effect.suspend(() =>
    existsSync(path)
      ? Effect.map(
          Effect.flatMap(
            readOnly(path, busyTimeoutMillis, failure),
            checkedReader(known, failure, reader),
          ),
          (opening) => Option.some(opening),
        )
      : Effect.succeed(Option.none<ReaderOpening<A>>()),
  )

/**
 * A store opened to read, with a refusing version turned into the open's
 * failure: `StoreVersionNewer`, carrying the store's known version
 * `known`, for a newer store, and the store's own error, built by
 * `refused`, for one below 0 (owner ruling P2).
 */
export const refusedAsFailure =
  <A, E>(path: string, known: number, refused: (reason: string) => E) =>
  (
    opened: Option.Option<ReaderOpening<A>>,
  ): Effect.Effect<Option.Option<A>, E | StoreVersionNewer> =>
    Effect.mapError(
      Effect.fromResult(
        Option.match(opened, {
          onNone: () => Result.succeed(Option.none<A>()),
          onSome: (opening) =>
            Result.map(opening, (reader) => Option.some(reader)),
        }),
      ),
      refusalFailure(path, known, refused),
    )

/**
 * Opens `path` read-only for the scope, closing it when the scope ends, and
 * sets `busy_timeout`.
 */
const readOnly = <E>(
  path: string,
  busyTimeoutMillis: number,
  failure: (error: unknown) => E,
) =>
  Effect.flatMap(
    Effect.acquireRelease(
      Effect.try({
        try: () => new Database(path, { readonly: true }),
        catch: failure,
      }),
      (db) =>
        Effect.sync(() => {
          db.close()
        }),
    ),
    (db) =>
      Effect.try({
        try: () => {
          db.exec(`PRAGMA busy_timeout=${String(busyTimeoutMillis)}`)
          return db
        },
        catch: failure,
      }),
  )

/**
 * Reads the version on `db`, decides on it against `known`, and builds `reader`
 * over it when the version allows.
 */
const checkedReader =
  <A, E>(
    known: number,
    failure: (error: unknown) => E,
    reader: (db: Database, version: number) => A,
  ) =>
  (db: Database): Effect.Effect<ReaderOpening<A>, E> =>
    Effect.map(readStoreVersion(db, known, failure), (read) =>
      Result.map(usableVersion(read.decision), () => reader(db, read.version)),
    )
