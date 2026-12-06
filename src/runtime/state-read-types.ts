// The shapes of the read-only readers `status` uses: the log reader, the
// ledger reader, what one versioned read found and how a store's open can
// be refused. state-read.ts opens them.
import type { Effect, Result } from "effect"
import type {
  LoggedEvent,
  LogPosition,
  ProjectLogError,
} from "../domain/events.ts"
import type {
  LedgerBusy,
  LedgerError,
  LedgerSnapshot,
} from "../domain/ledger.ts"
import type {
  StoreVersionNewer,
  StoreVersionRefusal,
} from "../domain/store-version.ts"

/** The version a {@link LogReader} read at its open. */
interface LogReaderVersion {
  /**
   * The log's format version as its header read at the open, decoded as an
   * integer: 0 for a log v0.1.0 wrote and no writer has stamped since, 1
   * for a log not yet raised, 2 for one a v0.2 event raised, 3 for one a
   * task review raised, 4 for one a launcher or a recorded cost raised (a
   * step's or task review's intent or end batch), 5 for one a logged change
   * raised (`tl change`, dogfood-22), the format this release knows. The
   * reader stamps nothing. Each read decides on the version its own
   * snapshot reads, which another connection may have changed since the
   * open.
   */
  readonly version: number
}

/** A project log opened only to read. */
export interface LogReader extends LogReaderVersion {
  /**
   * Every event after `position`, in order, read in one deferred
   * transaction whose first statement reads the version and decides on it
   * (review finding F6). At 0, 1, 2, 3, 4 or 5, each a format this release
   * reads, the events are read.
   * A newer log fails with `StoreVersionNewer` and one below 0 with
   * ProjectLogError (owner ruling P2), and no event is read.
   */
  readonly readFrom: (
    position: LogPosition,
  ) => Effect.Effect<
    ReadonlyArray<LoggedEvent>,
    ProjectLogError | StoreVersionNewer
  >
  /**
   * The events {@link LogReader.readFrom} reads after `position`, with the
   * version the same snapshot's header read, so status can report the
   * version the events came from (review finding F6). Fails as `readFrom`
   * does.
   */
  readonly versionedFrom: (
    position: LogPosition,
  ) => Effect.Effect<VersionedEvents, ProjectLogError | StoreVersionNewer>
}

/**
 * Events read from a log, with the format version their snapshot's header read.
 */
export interface VersionedEvents {
  /**
   * The header's `user_version` as the snapshot read it: 0, 1, 2, 3, 4 or 5.
   */
  readonly version: number
  /** The events, in order. */
  readonly events: ReadonlyArray<LoggedEvent>
}

/** The ledger opened only to read. */
export interface LedgerReader {
  /**
   * The ledger's format version as its header read at the open, decoded as an
   * integer: 0 for a ledger v0.1.0 wrote and no writer has stamped since, 1 for
   * the format this release knows (`knownLedgerVersion`). The reader stamps
   * nothing. Each read decides on the version its own snapshot reads, which
   * another connection may have changed since the open.
   */
  readonly version: number
  /**
   * The ledger's version and, when Domain's decision on it allows, every
   * stored row, both read in one deferred transaction (review finding F6).
   * A refusing version (newer, or below 0) is given as a value, and no row
   * is read.
   */
  readonly snapshot: Effect.Effect<
    VersionedRead<LedgerSnapshot>,
    LedgerError | LedgerBusy
  >
  /**
   * Every stored row, read as {@link LedgerReader.snapshot} reads them. A
   * newer ledger fails with `StoreVersionNewer` and one below 0 with
   * LedgerError (owner ruling P2), and no row is read.
   */
  readonly read: Effect.Effect<
    LedgerSnapshot,
    LedgerError | LedgerBusy | StoreVersionNewer
  >
}

/**
 * A store's file opened to read: the reader, or the version decision
 * that refused it (newer, or below 0) before any row was read.
 */
export type ReaderOpening<A> = Result.Result<A, StoreVersionRefusal>

/**
 * What one read of a store found, all from one snapshot (review finding
 * F6): the format `version` its header read, and either the `rows`, when
 * Domain's decision on that version, against the store's known version,
 * allows reading (unstamped, older readable or current), or the decision
 * that refused the store (newer, or below 0),
 * with no row read.
 */
export interface VersionedRead<A> {
  /** The header's `user_version` as the snapshot read it. */
  readonly version: number
  /** The rows, or the decision that refused the store. */
  readonly rows: Result.Result<A, StoreVersionRefusal>
}
