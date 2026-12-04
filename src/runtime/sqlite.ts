// What the Runtime's SQLite stores share: recognizing a lock timeout and
// reading an error's message without `instanceof` (bun:sqlite throws a
// SQLiteError with a `code` and a `message`), opening a writer in WAL
// mode whose WAL files stay on close, and the store format version
// (dogfood-5, owner rulings P1 to P3). The version lives in SQLite's
// `PRAGMA user_version` header field; this module reads it, decodes it
// with a Schema and hands it, with the store's own known version, to
// Domain's `decideStoreVersion`. A writer's open (`openWriter`) checks it
// on a read-only connection first, then again inside the
// `BEGIN IMMEDIATE` transaction that creates the tables and stamps an
// unstamped store 1 (`firstStoreVersion`), whatever the store's known
// version; only the project log's raise (`project-log.ts`) writes a later
// one.
import { Option, Schema } from "effect"

export { openWriter } from "./sqlite-open.ts"
export {
  type ConnectSqlite,
  type StoreWriter,
  busyTimeoutOf,
  connectSqlite,
} from "./sqlite-store.ts"
export { type TxConnection, transaction } from "./sqlite-transaction.ts"
export {
  type StoreVersionRead,
  readStoreVersion,
  refusalFailure,
  usableVersion,
} from "./sqlite-version.ts"
export { isWal, keepWalFiles, walRefusal } from "./sqlite-wal.ts"

/** SQLite's result code for a lock held past `busy_timeout`. */
const SqliteCodes = { Busy: "SQLITE_BUSY" } as const

/** Whether a thrown error is SQLite's SQLITE_BUSY (a lock held too long). */
export const isSqliteBusy = Schema.is(
  Schema.Struct({ code: Schema.Literal(SqliteCodes.Busy) }),
)

const messageOf = Schema.decodeUnknownOption(
  Schema.Struct({ message: Schema.String }),
)

/** The message of a thrown error, or a fixed text when it has none. */
export const sqliteReason = (error: unknown): string =>
  Option.match(messageOf(error), {
    onNone: () => "unknown SQLite error",
    onSome: ({ message }) => message,
  })
