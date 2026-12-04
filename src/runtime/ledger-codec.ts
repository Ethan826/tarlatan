// The ledger's mapping of SQLite failures and its row codecs: rows stored
// as their Schema encoding in JSON, each failure a `LedgerError` or, for a
// held lock, `LedgerBusy`. The reads and the appends both use them.
import { Effect, Schema } from "effect"
import { LedgerSeq } from "../domain/ids.ts"
import { LedgerBusy, LedgerError } from "../domain/ledger.ts"
import { LedgerRow } from "../domain/ledger-rows.ts"
import { isSqliteBusy, sqliteReason } from "./sqlite.ts"

/** Maps a thrown SQLite error to LedgerBusy (lock held) or LedgerError. */
export const toFailure = (error: unknown): LedgerBusy | LedgerError =>
  isSqliteBusy(error)
    ? new LedgerBusy()
    : new LedgerError({ reason: sqliteReason(error) })

/** Runs a synchronous SQLite call, mapping a thrown error. */
export const withDb = <A>(use: () => A) =>
  Effect.try({ try: use, catch: toFailure })

/** Turns a lock timeout inside an open transaction into LedgerError. */
export const busyAsError = <A, E>(effect: Effect.Effect<A, E | LedgerBusy>) =>
  Effect.catchTag(effect, "LedgerBusy", () =>
    Effect.fail(new LedgerError({ reason: "lock lost inside a transaction" })),
  )

/** Encodes a row as JSON text, or fails with `LedgerError`. */
export const encodeRow = (row: LedgerRow) =>
  Effect.mapError(Schema.encodeEffect(RowJson)(row), schemaFailure("encode"))

/** Decodes a row from JSON text, or fails with `LedgerError`. */
export const decodeRow = (body: unknown) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(RowJson)(body),
    schemaFailure("decode"),
  )

/** Decodes the stored rows, or fails with `LedgerError`. */
export const decodeStored = (rows: unknown) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(StoredRows)(rows),
    schemaFailure("stored rows"),
  )

/** Decodes the last-seq row, or fails with `LedgerError`. */
export const decodeLast = (row: unknown) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(LastSeq)(row),
    schemaFailure("ledgerSeq"),
  )

/** Wraps a Schema failure as LedgerError, keeping its message. */
const schemaFailure =
  (context: string) => (issue: { readonly message: string }) =>
    new LedgerError({ reason: `${context}: ${issue.message}` })

/** The JSON text of one ledger row. */
const RowJson = Schema.fromJsonString(LedgerRow)

/** The stored rows: a seq and the JSON body. */
const StoredRows = Schema.Array(
  Schema.Struct({ seq: LedgerSeq, body: Schema.String }),
)

/** The row that holds the last seq. */
const LastSeq = Schema.Struct({ last: Schema.Int })
