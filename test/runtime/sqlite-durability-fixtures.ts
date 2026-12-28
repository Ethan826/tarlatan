// Fixtures of the dogfood-38 ruling 1 tests: a connect function whose
// connection starts with `synchronous`, `fullfsync` and
// `checkpoint_fullfsync` all at 0, so a setter the open leaves out shows,
// and that records every statement the open runs on it, its close
// included, and can answer a query with a row a test injects in place of
// SQLite's; the two writer stores as cases; and the values read back on
// the raw connection.
import type { Database, Statement } from "bun:sqlite"
import { Effect, Option, Schema } from "effect"
import type { Scope } from "effect"
import { ProjectLogError } from "../../src/domain/events.ts"
import { LedgerError } from "../../src/domain/ledger.ts"
import { openLedgerWith } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLogWith } from "../../src/runtime/project-log.ts"
import {
  type ConnectSqlite,
  connectSqlite,
} from "../../src/runtime/sqlite-store.ts"
import { appendIn, grant } from "./ledger-sqlite-fixtures.ts"
import { at, bound } from "./project-log-fixtures.ts"

/** A busy timeout for these opens, in milliseconds; nothing contends. */
export const busyMillis = 1_000

/**
 * The row a query's `get` returns in place of SQLite's, when a test
 * injects one for that SQL; null is a query that gave no row.
 */
export type Answer = (sql: string) => Option.Option<unknown>

/** No row injected: every query is SQLite's own. */
export const noAnswer: Answer = () => Option.none()

/** One writer store: how it opens and what its refusal is. */
export interface StoreCase {
  readonly name: string
  readonly openWith: (
    connect: ConnectSqlite,
  ) => (
    path: string,
    busyTimeoutMillis: number,
  ) => Effect.Effect<unknown, unknown, Scope.Scope>
  /**
   * Opens the store as `openWith` does, runs `afterOpen`, then writes one
   * record through the writer the open returned (an event or a grant).
   */
  readonly openAndWrite: (
    connect: ConnectSqlite,
  ) => (
    path: string,
    busyTimeoutMillis: number,
    afterOpen: Effect.Effect<void>,
  ) => Effect.Effect<unknown, unknown, Scope.Scope>
  /** Whether an error is the store's refusal (`store.refused`). */
  readonly isRefusal: (error: unknown) => boolean
  /** Every format version an existing store of this kind can carry. */
  readonly versions: ReadonlyArray<number>
}

/** The log, at versions 0 to 6 (6 since dogfood-55). */
export const logCase: StoreCase = {
  name: "log",
  openWith: openProjectLogWith,
  openAndWrite: (connect) => (path, busyMillisGiven, afterOpen) =>
    Effect.flatMap(openProjectLogWith(connect)(path, busyMillisGiven), (log) =>
      Effect.andThen(afterOpen, log.append(at(0), [bound])),
    ),
  isRefusal: Schema.is(ProjectLogError),
  versions: [0, 1, 2, 3, 4, 5, 6],
}

/** The ledger, at versions 0 and 1. */
export const ledgerCase: StoreCase = {
  name: "ledger",
  openWith: openLedgerWith,
  openAndWrite: (connect) => (path, busyTimeoutMillis, afterOpen) =>
    Effect.flatMap(openLedgerWith(connect)(path, busyTimeoutMillis), (store) =>
      Effect.andThen(afterOpen, appendIn(store, [grant("durable")])),
    ),
  isRefusal: Schema.is(LedgerError),
  versions: [0, 1],
}

/** The three settings as each reads back on `db`. */
export const durabilityOf = (db: Database) => ({
  synchronous: db.query("PRAGMA synchronous").get(),
  fullfsync: db.query("PRAGMA fullfsync").get(),
  checkpoint_fullfsync: db.query("PRAGMA checkpoint_fullfsync").get(),
})

/** What {@link durabilityOf} reads on a connection the fixture just made. */
export const startsAt = {
  synchronous: { synchronous: 0 },
  fullfsync: { fullfsync: 0 },
  checkpoint_fullfsync: { checkpoint_fullfsync: 0 },
}

/** What {@link durabilityOf} reads on a writer the open returned. */
export const durable = {
  synchronous: { synchronous: 2 },
  fullfsync: { fullfsync: 1 },
  checkpoint_fullfsync: { checkpoint_fullfsync: 1 },
}

/** A statement whose every read gives the injected `row`. */
const answering = (row: unknown): Statement => ({
  all: () => (row === null ? [] : [row]),
  get: () => row,
  run: () => undefined,
})

/**
 * `db` with each `exec`, `query` and `close` recorded in `trace` before it
 * runs, as `exec <sql>`, `query <sql>` and `close`; a query with an injected
 * answer never reaches SQLite. The proxy uses the original connection and
 * exposes only `exec`, `query`, `close`, `fileControl` and `inTransaction`;
 * every other key reads as `undefined`.
 */
const traced = (
  db: Database,
  trace: Array<string>,
  answer: Answer,
): Database => {
  const exec: Database["exec"] = (sql) => {
    trace.push(`exec ${sql}`)
    db.exec(sql)
  }
  const query: Database["query"] = (sql) => {
    trace.push(`query ${sql}`)
    return Option.match(answer(sql), {
      onNone: () => db.query(sql),
      onSome: answering,
    })
  }
  const close: Database["close"] = () => {
    trace.push("close")
    db.close()
  }
  const fileControl: Database["fileControl"] = (op, value) =>
    db.fileControl(op, value)
  return new Proxy(db, {
    get: (target, key): unknown => {
      switch (key) {
        case "exec":
          return exec
        case "query":
          return query
        case "close":
          return close
        case "fileControl":
          return fileControl
        case "inTransaction":
          return target.inTransaction
        default:
          return undefined
      }
    },
  })
}

/**
 * A connect function over production's `connectSqlite`. Each connection
 * it makes is first set to `synchronous` 0, `fullfsync` 0 and
 * `checkpoint_fullfsync` 0, and what those read back then is kept in
 * `started`; the raw connection is kept in `raw`, and the open receives
 * the recording wrapper.
 */
export const tracedConnect = (answer: Answer) => {
  const trace: Array<string> = []
  const raw: Array<Database> = []
  const started: Array<unknown> = []
  const connect: ConnectSqlite = (path) => {
    const db = connectSqlite(path)
    db.exec("PRAGMA synchronous=0")
    db.exec("PRAGMA fullfsync=0")
    db.exec("PRAGMA checkpoint_fullfsync=0")
    started.push(durabilityOf(db))
    raw.push(db)
    return traced(db, trace, answer)
  }
  return { connect, trace, raw, started }
}
