// What `status` takes from the ledger of the target in force, in one
// read-only read; apart from the status wiring because it decides on the
// ledger's version alone.
import { Effect, Match, Option, Result } from "effect"
import type { Scope } from "effect"
import type {
  LedgerBusy,
  LedgerError,
  LedgerSnapshot,
} from "../domain/ledger.ts"
import {
  invalidVersionReason,
  knownLedgerVersion,
  StoreVersionNewer,
  type StoreVersionRefusal,
} from "../domain/store-version.ts"
import { openLedgerReading } from "../runtime/state-read.ts"
import { type VersionedRead } from "../runtime/state-read-types.ts"
import {
  LedgerVersionInvalid,
  type StatusFinding,
  type TargetInForce,
} from "./status-target-kinds.ts"

/**
 * What status took from the ledger of the target in force, all from one
 * read (review finding F6): its rows, none when there is no ledger or its
 * version refused it; the format version that read's snapshot found; and
 * the finding when that version refused it (owner ruling P6).
 */
export interface LedgerTaken {
  /**
   * Every ledger row as read; none with no ledger, or one refused for its
   * version.
   */
  readonly rows: Option.Option<LedgerSnapshot>
  /** The ledger's format version as the read found it; none with no ledger. */
  readonly version: Option.Option<number>
  /** The finding for a ledger refused for its version (newer, or below 0). */
  readonly finding: Option.Option<StatusFinding>
}

/**
 * How long a status read waits for a lock SQLite holds briefly, in
 * milliseconds.
 */
export const busyTimeoutMillis = 5_000

/**
 * No ledger: no target is in force or no ledger file is there, so no rows, no
 * version and no finding.
 */
const noLedger: LedgerTaken = {
  rows: Option.none(),
  version: Option.none(),
  finding: Option.none(),
}

/**
 * The ledger of the target in force, opened read-only for the scope and
 * read once; no ledger when its file is missing or no target is in force.
 */
export const ledgerOf = (
  inForce: TargetInForce,
): Effect.Effect<LedgerTaken, LedgerError | LedgerBusy, Scope.Scope> =>
  Match.value(inForce).pipe(
    Match.tag("NoTargetInForce", () => Effect.succeed(noLedger)),
    Match.orElse((target) => ledgerAt(target.binding.ledger)),
  )

/**
 * What status takes from one read of the ledger at `path`. When the
 * version the read's snapshot found allows reading, its rows and that
 * version. When it refused the ledger, at the open or in the snapshot
 * (owner ruling P6, review finding F6), no rows, so status reads the
 * ledger as having none, the version found, and the finding that says why.
 */
export const ledgerTaken =
  (path: string) =>
  (read: VersionedRead<LedgerSnapshot>): LedgerTaken =>
    Result.match(read.rows, {
      onSuccess: (rows): LedgerTaken => ({
        rows: Option.some(rows),
        version: Option.some(read.version),
        finding: Option.none(),
      }),
      onFailure: (refusal): LedgerTaken => ({
        rows: Option.none(),
        version: Option.some(read.version),
        finding: Option.some(versionFinding(path, refusal)),
      }),
    })

/**
 * The ledger at `path`, opened read-only for the scope and read once; see
 * {@link LedgerTaken}.
 */
const ledgerAt = (path: string) =>
  Effect.map(openLedgerReading(path, busyTimeoutMillis), (opened) =>
    Option.match(opened, { onNone: () => noLedger, onSome: ledgerTaken(path) }),
  )

/**
 * The finding for the ledger at `path` refused for its version: newer, or below
 * 0 (owner rulings P2, P6).
 */
const versionFinding = (
  path: string,
  refusal: StoreVersionRefusal,
): StatusFinding =>
  Match.value(refusal).pipe(
    Match.withReturnType<StatusFinding>(),
    Match.tag(
      "StoreNewer",
      (newer) =>
        new StoreVersionNewer({
          path,
          found: newer.found,
          known: knownLedgerVersion,
        }),
    ),
    Match.tag(
      "StoreVersionInvalid",
      (invalid) =>
        new LedgerVersionInvalid({
          path,
          found: invalid.found,
          reason: invalidVersionReason(invalid.found),
        }),
    ),
    Match.exhaustive,
  )
