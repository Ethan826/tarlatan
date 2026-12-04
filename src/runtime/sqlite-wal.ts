// WAL mode for a store's writer: whether `PRAGMA journal_mode=WAL` took,
// and keeping the WAL files when the connection closes. The writer's open
// in sqlite-open.ts asks both before it uses a connection.
import { constants, type Database } from "bun:sqlite"
import { Option, Schema } from "effect"

/**
 * Whether a `PRAGMA journal_mode=WAL` result row reports WAL. SQLite keeps
 * another mode silently where WAL cannot apply (an in-memory database, some
 * network filesystems), and the stores rely on WAL.
 */
export const isWal = (row: unknown): boolean =>
  Option.exists(decodeJournalMode(row), (r) => r.journal_mode === walMode)

/**
 * Asks SQLite to keep the WAL and shared-memory (`-shm`) files when this
 * connection closes (`SQLITE_FCNTL_PERSIST_WAL`,
 * sqlite.org/c3ref/c_fcntl_begin_atomic_write.html); true when SQLite
 * accepted. Every writer sets it, so the last one to close checkpoints
 * the WAL but leaves both files in place. Without it, the WAL files are
 * deleted on close, and a later read-only connection (`status`) creates
 * both and cannot delete them, which writes to the state directory
 * (review item B11). Apple's system SQLite, which Bun uses on macOS,
 * already keeps them; Bun's bundled SQLite on Linux does not.
 */
export const keepWalFiles = (db: Database): boolean =>
  db.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, switchedOn) === sqliteOk

/**
 * Why a newly opened writer cannot be used: none when its journal mode is
 * WAL (`mode` is the `PRAGMA journal_mode=WAL` row) and SQLite agreed to
 * keep the WAL files ({@link keepWalFiles}), otherwise the reason.
 */
export const walRefusal = (
  mode: unknown,
  walKept: boolean,
): Option.Option<string> =>
  isWal(mode) ? keptRefusal(walKept) : Option.some(walModeNotTaken)

/** None when SQLite keeps the WAL files, otherwise the refusal. */
const keptRefusal = (walKept: boolean): Option.Option<string> =>
  walKept ? Option.none() : Option.some(walFilesNotKept)

const JournalMode = Schema.Struct({ journal_mode: Schema.String })

const decodeJournalMode = Schema.decodeUnknownOption(JournalMode)

/** The journal mode SQLite's journal-mode pragma reports for WAL. */
const walMode = "wal"

/** SQLite's numeric result code for success, `SQLITE_OK`. */
const sqliteOk = 0

/** The value that switches a boolean file control on. */
const switchedOn = 1

/** The refusal when SQLite keeps another journal mode. */
const walModeNotTaken = "WAL journal mode did not take effect"

/** The refusal when SQLite will not keep the WAL files on close. */
const walFilesNotKept = "SQLite refused to keep the WAL files on close"
