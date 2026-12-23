// The ledger's tables: their names, which table holds each row kind, and
// the SQL that creates them and reads them back as one union. It stands
// apart from the connection and the transaction in ledger-sqlite.ts.
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { LedgerError } from "../domain/ledger.ts"
import {
  Allocation,
  Charged,
  Grant,
  GrantCanceled,
  type LedgerRow,
  PeriodOpened,
  RateUpdated,
  ReadingRow,
  Reserve,
  Retirement,
  SpendDown,
  SpendDownCanceled,
} from "../domain/ledger-rows.ts"

/** One of the ledger's table names. */
export type Table = (typeof Tables)[keyof typeof Tables]

/** The table names (design "Where the ledger lives"). */
export const Tables = {
  Grants: "grants",
  Charges: "charges",
  GrantCancellations: "grantCancellations",
  Readings: "readings",
  Periods: "periods",
  Reserves: "reserves",
  Allocations: "allocations",
  SpendDowns: "spendDowns",
  SpendDownCancellations: "spendDownCancellations",
  Retirements: "retirements",
  RateUpdates: "rateUpdates",
} as const

/** Which table holds each row kind, tested with the kind's Schema guard. */
const tableGuards: ReadonlyArray<
  readonly [(row: LedgerRow) => boolean, Table]
> = [
  [Schema.is(Grant), Tables.Grants],
  [Schema.is(Charged), Tables.Charges],
  [Schema.is(GrantCanceled), Tables.GrantCancellations],
  [Schema.is(ReadingRow), Tables.Readings],
  [Schema.is(PeriodOpened), Tables.Periods],
  [Schema.is(Reserve), Tables.Reserves],
  [Schema.is(Allocation), Tables.Allocations],
  [Schema.is(SpendDown), Tables.SpendDowns],
  [Schema.is(SpendDownCanceled), Tables.SpendDownCancellations],
  [Schema.is(Retirement), Tables.Retirements],
  [Schema.is(RateUpdated), Tables.RateUpdates],
]

const tables: ReadonlyArray<Table> = Arr.map(tableGuards, ([, table]) => table)

const settleTables: ReadonlyArray<Table> = [
  Tables.Charges,
  Tables.GrantCancellations,
]

/** The query that reads every stored row of every table in seq order. */
export const unionSql = `${Arr.join(
  Arr.map(tables, (table) => `SELECT seq, body FROM ${table}`),
  " UNION ALL ",
)} ORDER BY seq`

/** The table that holds `row`; every row kind has one. */
export const tableFor = (row: LedgerRow) =>
  Effect.fromOption(
    Option.map(
      Arr.findFirst(tableGuards, ([is]) => is(row)),
      ([, table]) => table,
    ),
    () => new LedgerError({ reason: "a row kind with no table" }),
  )

/** The table of the other settle kind: a charge's opposite is a cancel. */
export const oppositeOf = (table: Table): Table =>
  table === Tables.Charges ? Tables.GrantCancellations : Tables.Charges

// `tableSql` and `uniqueGrantSql` stay above `schemaSql`, which calls them
// as the module loads.
const tableSql = (table: Table) =>
  String.ReducerConcat.combineAll([
    `CREATE TABLE IF NOT EXISTS ${table} `,
    "(seq INTEGER PRIMARY KEY, body TEXT NOT NULL, grantId TEXT)",
  ])

const uniqueGrantSql = (table: Table) =>
  `CREATE UNIQUE INDEX IF NOT EXISTS ${table}_grantId ON ${table} (grantId)`

/** The statements that create the ledger's tables and seed `ledgerSeq`. */
export const schemaSql: ReadonlyArray<string> = [
  String.ReducerConcat.combineAll([
    "CREATE TABLE IF NOT EXISTS ledgerSeq ",
    "(id INTEGER PRIMARY KEY CHECK (id = 1), last INTEGER NOT NULL)",
  ]),
  "INSERT OR IGNORE INTO ledgerSeq (id, last) VALUES (1, 0)",
  ...Arr.map(tables, tableSql),
  ...Arr.map(settleTables, uniqueGrantSql),
]
