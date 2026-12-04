// The ledger's append of one row: it picks the table, skips a repeated
// charge or cancel, fails on a grant settled the other way, and writes the
// row at the next seq. It stands apart from the connection in
// ledger-sqlite.ts.
import type { Database } from "bun:sqlite"
import { Effect, Option, Schema } from "effect"
import type { GrantId } from "../domain/ids.ts"
import { LedgerSeq } from "../domain/ids.ts"
import { GrantSettled } from "../domain/ledger.ts"
import {
  Charged,
  GrantCanceled,
  type LedgerRow,
} from "../domain/ledger-rows.ts"
import { decodeLast, encodeRow, withDb } from "./ledger-codec.ts"
import { type Table, oppositeOf, tableFor } from "./ledger-tables.ts"

/** Writes one row at the next seq, or skips a repeated charge or cancel. */
export const appendOne = (db: Database) => (row: LedgerRow) =>
  Effect.gen(function* () {
    const table = yield* tableFor(row)
    const grant = settledGrant(row)
    const write = Option.isSome(grant)
      ? yield* shouldWriteSettle(db, table, grant.value)
      : true
    if (!write) return Option.none<LedgerSeq>()
    const seq = yield* nextSeq(db)
    yield* insertAt(db, table, row, seq)
    return Option.some(seq)
  })

/**
 * Whether to write a settle row: skip it if the grant already has one of
 * the same kind; fail if it has the other kind (a grant is settled once).
 */
const shouldWriteSettle = (db: Database, table: Table, grantId: GrantId) =>
  Effect.gen(function* () {
    if (yield* hasGrant(db, oppositeOf(table), grantId))
      return yield* new GrantSettled({ grantId })
    return !(yield* hasGrant(db, table, grantId))
  })

/** Whether `table` holds a row for `grantId`. */
const hasGrant = (db: Database, table: Table, grantId: GrantId) =>
  withDb(
    () =>
      db
        .query(`SELECT 1 AS found FROM ${table} WHERE grantId = ?`)
        .get(grantId) !== null,
  )

/** The next seq: one past the last one committed. */
const nextSeq = (db: Database) =>
  Effect.map(
    Effect.flatMap(
      withDb(() => db.query("SELECT last FROM ledgerSeq WHERE id = 1").get()),
      decodeLast,
    ),
    ({ last }) => LedgerSeq.make(last + 1),
  )

/** Inserts `row` at `seq` and records `seq` as the last one used. */
const insertAt = (db: Database, table: Table, row: LedgerRow, seq: LedgerSeq) =>
  Effect.flatMap(encodeRow(row), (body) =>
    withDb(() => {
      db.query(
        `INSERT INTO ${table} (seq, body, grantId) VALUES (?, ?, ?)`,
      ).run(seq, body, Option.getOrNull(settledGrant(row)))
      db.query("UPDATE ledgerSeq SET last = ? WHERE id = 1").run(seq)
    }),
  )

/** The grant a charge or cancel settles, if the row is one. */
const settledGrant = (row: LedgerRow): Option.Option<GrantId> =>
  Schema.is(Charged)(row) || Schema.is(GrantCanceled)(row)
    ? Option.some(row.grantId)
    : Option.none()
