// A store's format version as SQLite's `PRAGMA user_version` holds it:
// reading and decoding it, asking Domain what it allows, and the failure a
// refused version becomes. The writer's open and the project log's raise
// both use it.
import type { Database } from "bun:sqlite"
import { Effect, Match, Result, Schema } from "effect"
import {
  decideStoreVersion,
  invalidVersionReason,
  type StoreVersionDecision,
  StoreVersionNewer,
  type StoreVersionRefusal,
} from "../domain/store-version.ts"

/**
 * A store's format version as `PRAGMA user_version` read it, and what Domain
 * decided it allows.
 */
export interface StoreVersionRead {
  /** The header's `user_version` as read; 0 for a store v0.1.0 wrote. */
  readonly version: number
  /** Domain's decision for that version. */
  readonly decision: StoreVersionDecision
}

/** The `PRAGMA user_version` result row, decoded as a signed integer. */
const UserVersion = Schema.Struct({ user_version: Schema.Int })

/**
 * Reads `PRAGMA user_version` on `db`, decodes it with a Schema into an
 * integer and asks Domain's `decideStoreVersion` what it allows for a
 * store whose known version is `known` (`knownLedgerVersion` or
 * `knownLogVersion`). A thrown SQLite error or a row that does not decode
 * becomes the store's own error through `failure`. Reads only. Inside a
 * transaction the read is the transaction's, since the field is in the
 * header on page 1.
 */
export const readStoreVersion = <E>(
  db: Database,
  known: number,
  failure: (error: unknown) => E,
): Effect.Effect<StoreVersionRead, E> =>
  Effect.flatMap(
    Effect.try({
      try: () => db.query("PRAGMA user_version").get(),
      catch: failure,
    }),
    (row) =>
      Effect.map(
        Effect.mapError(decodeUserVersion(row), failure),
        (decoded): StoreVersionRead => ({
          version: decoded.user_version,
          decision: decideStoreVersion(decoded.user_version, known),
        }),
      ),
  )

/**
 * Whether a store with `decision` may be read and written: an unstamped,
 * older readable or current store may, and a newer or negative one is
 * refused with its decision.
 */
export const usableVersion = (
  decision: StoreVersionDecision,
): Result.Result<void, StoreVersionRefusal> =>
  Match.value(decision).pipe(
    Match.withReturnType<Result.Result<void, StoreVersionRefusal>>(),
    Match.tag(
      "StoreUnstamped",
      "StoreOlderReadable",
      "StoreCurrent",
      () => Result.void,
    ),
    Match.tag("StoreNewer", (newer) => Result.fail(newer)),
    Match.tag("StoreVersionInvalid", (invalid) => Result.fail(invalid)),
    Match.exhaustive,
  )

/**
 * The failure of the store at `path`, whose known version is `known`, for
 * a refused version: a newer one is `StoreVersionNewer` carrying `known`,
 * and a negative one is the store's own error, built by `refused` from
 * ruling P2's reason.
 */
export const refusalFailure =
  <E>(path: string, known: number, refused: (reason: string) => E) =>
  (refusal: StoreVersionRefusal): E | StoreVersionNewer =>
    Result.match(refusalOutcome(path, known, refusal), {
      onSuccess: (newer): E | StoreVersionNewer => newer,
      onFailure: refused,
    })

/**
 * A refusal of the store at `path`, whose known version is `known`, before
 * the store's own error is built: `StoreVersionNewer` for a newer store,
 * or ruling P2's reason for one below 0.
 */
const refusalOutcome = (
  path: string,
  known: number,
  refusal: StoreVersionRefusal,
): Result.Result<StoreVersionNewer, string> =>
  Match.value(refusal).pipe(
    Match.withReturnType<Result.Result<StoreVersionNewer, string>>(),
    Match.tag("StoreNewer", (newer) =>
      Result.succeed(
        new StoreVersionNewer({ path, found: newer.found, known }),
      ),
    ),
    Match.tag("StoreVersionInvalid", (invalid) =>
      Result.fail(invalidVersionReason(invalid.found)),
    ),
    Match.exhaustive,
  )

const decodeUserVersion = Schema.decodeUnknownEffect(UserVersion)
