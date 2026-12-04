// How a read-only reader maps a SQLite failure and a refused version to a
// store's own error: the project log's `ProjectLogError`, and the
// ledger's `LedgerBusy` or `LedgerError`.
import { LedgerBusy, LedgerError } from "../domain/ledger.ts"
import { ProjectLogError } from "../domain/events.ts"
import { isSqliteBusy, sqliteReason } from "./sqlite.ts"

/**
 * Maps a thrown SQLite error, or a version that does not decode, to
 * ProjectLogError.
 */
export const logFailure = (error: unknown) =>
  new ProjectLogError({ reason: sqliteReason(error) })

/** The log's error for a refusal with `reason`. */
export const logRefused = (reason: string) => new ProjectLogError({ reason })

/**
 * Maps a thrown SQLite error to LedgerBusy (a lock held too long) or
 * LedgerError.
 */
export const ledgerFailure = (error: unknown): LedgerError | LedgerBusy =>
  isSqliteBusy(error)
    ? new LedgerBusy()
    : new LedgerError({ reason: sqliteReason(error) })

/** The ledger's error for a refusal with `reason`. */
export const ledgerRefused = (reason: string) => new LedgerError({ reason })
