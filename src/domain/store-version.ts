// The format version of tarlatan's two SQLite stores, the shared usage
// ledger and each project's event log (dogfood-5; owner rulings P1 to P6,
// 2026-11-24; v0.2.0 design "Constraints", dogfood-6). Runtime keeps it in
// SQLite's `PRAGMA user_version` header field
// (sqlite.org/pragma.html#pragma_user_version). v0.1.0 never wrote the
// field, so a store it wrote reads 0 and already has format 1. Each store
// has its own known version: the ledger 1 and the project log 3
// (dogfood-17). This module holds those versions, the pure decision from a
// version read to what a store may do with it, the refusal of a store
// stamped by a newer release, the format each log event needs, and the
// version an append raises the log to. Runtime reads the pragma and
// branches on the decision; it never compares versions itself.
import { Array as Arr, Match, Option, Schema } from "effect"
import type { ProjectEvent } from "./events.ts"
import { CloseKinds } from "./session.ts"
import type { RulingAdded, SessionClosed } from "./session-events.ts"

/**
 * The version a store is stamped with when it is unstamped (reads 0) or
 * new: format 1, the format v0.1.0 and v0.1.1 wrote. Neither store is
 * ever stamped with a later version; only the log's raise writes one.
 */
export const firstStoreVersion = 1

/**
 * The usage ledger's format version this release reads and writes. The
 * ledger's format has not changed since v0.1.0, so it stays at 1 and is
 * never raised (v0.2.0 design, "Constraints").
 */
export const knownLedgerVersion = 1

/**
 * The project log's format version this release reads and writes: 3, the
 * format of the task review's events, which v0.2.x does not decode
 * (dogfood-17). A log at 1 or 2 is read as it is; an append raises it to
 * the highest format its batch needs, in that append's transaction, and
 * only when that format is at least 2 and above the log's (see
 * {@link formatNeeded} and {@link raisedLogVersion}).
 */
export const knownLogVersion = 3

/** The store reads 0: written by v0.1.0, or new; its format is 1, and a writer stamps it 1. */
export class StoreUnstamped extends Schema.TaggedClass<StoreUnstamped>()(
  "StoreUnstamped",
  {},
) {}

/**
 * The store is stamped `found`, from 1 up to, not including, its known
 * version: an older format this release reads as it is. Only the project
 * log can be in this state (at 1); its first event that needs the newer
 * format raises it.
 */
export class StoreOlderReadable extends Schema.TaggedClass<StoreOlderReadable>()(
  "StoreOlderReadable",
  {
    found: Schema.Int,
  },
) {}

/** The store is stamped with its known version: this release reads and writes it as it is. */
export class StoreCurrent extends Schema.TaggedClass<StoreCurrent>()(
  "StoreCurrent",
  {},
) {}

/**
 * The store is stamped `found`, above its known version: a newer release
 * wrote a format this one may misread, so it is neither read nor written.
 */
export class StoreNewer extends Schema.TaggedClass<StoreNewer>()("StoreNewer", {
  found: Schema.Int,
}) {}

/**
 * The store is stamped `found`, below 0. `user_version` is a signed
 * 32-bit integer and no tarlatan release writes a negative one (ruling
 * P2), so the store is neither read nor written, and it is not reported
 * as newer.
 */
export class StoreVersionInvalid extends Schema.TaggedClass<StoreVersionInvalid>()(
  "StoreVersionInvalid",
  {
    found: Schema.Int,
  },
) {}

/** What a store's version read allows; see {@link decideStoreVersion}. */
export const StoreVersionDecision = Schema.Union([
  StoreUnstamped,
  StoreOlderReadable,
  StoreCurrent,
  StoreNewer,
  StoreVersionInvalid,
])
/** What a store's version read allows; see {@link StoreVersionDecision}. */
export type StoreVersionDecision = typeof StoreVersionDecision.Type

/** The two decisions under which a store is neither read nor written. */
export type StoreVersionRefusal = StoreNewer | StoreVersionInvalid

/**
 * Decides what a store whose `user_version` reads `version` (an integer)
 * allows, given the store's own known version `known`
 * ({@link knownLedgerVersion} or {@link knownLogVersion}): below 0 is
 * {@link StoreVersionInvalid}, 0 is {@link StoreUnstamped}, from 1 up to,
 * not including, `known` is {@link StoreOlderReadable}, `known` is
 * {@link StoreCurrent}, and anything above is {@link StoreNewer}. Its
 * input is SQLite's `user_version`, a signed 32-bit integer, which
 * Runtime decodes with `Schema.Int` before calling it. The decision is
 * total over that range, from -2147483648 to 2147483647. A number that is
 * not an integer (`NaN`, 0.5) is outside the contract: the outcome's
 * `Schema.Int` field rejects it, and constructing a decision that carries
 * it raises a defect. No outcome lets a writer lower a version: a store
 * is stamped 1 when unstamped, and raised only by the first event that
 * needs the newer format.
 */
export const decideStoreVersion = (
  version: number,
  known: number,
): StoreVersionDecision =>
  version < 0
    ? new StoreVersionInvalid({ found: version })
    : version === 0
      ? new StoreUnstamped()
      : version < known
        ? new StoreOlderReadable({ found: version })
        : version === known
          ? new StoreCurrent()
          : new StoreNewer({ found: version })

/** The log format v0.1.1 decodes. */
export const v01Format = 1

/** The log format v0.2.x decodes and v0.1.1 does not. */
export const v02Format = 2

/** The log format of the task review's events, which v0.2.x does not decode (dogfood-17). */
export const taskReviewFormat = 3

/** A log format an event can need: 1 (v0.1), 2 (v0.2) or 3 (the task review, dogfood-17). */
export type LogFormat =
  typeof v01Format | typeof v02Format | typeof taskReviewFormat

/** An event v0.1.1 decodes: format 1. */
const formatOne = (): LogFormat => v01Format

/** An event v0.2.x decodes and v0.1.1 does not: format 2. */
const formatTwo = (): LogFormat => v02Format

/** An event v0.2.x does not decode: format 3. */
const formatThree = (): LogFormat => taskReviewFormat

/**
 * A `SessionClosed` needs format 2 only when its close kind is one v0.1.1
 * does not decode: `unconverged` (dogfood-7). The other kinds need 1.
 */
const closeFormat = (closed: SessionClosed): LogFormat =>
  closed.how === CloseKinds.Unconverged ? v02Format : v01Format

/**
 * A `RulingAdded` needs format 3 only when it carries `fromTaskRuling`, a
 * field v0.2.x does not decode (dogfood-18 owner ruling 4); without it,
 * 2, as before, so a session ruling never raises a log at 2.
 */
const rulingFormat = (added: RulingAdded): LogFormat =>
  Option.isSome(added.fromTaskRuling) ? taskReviewFormat : v02Format

/**
 * The lowest project log format that holds `event` (design "The log";
 * dogfood-17 owner ruling 1): 2 exactly for the events v0.1.1 does not
 * decode, which are `FindingsRecorded`, a `RulingAdded` without
 * `fromTaskRuling`, `FindingOverruled`, `RoundsGranted`, `SnapshotKept`, the eight events
 * of retry and back-up (`RetryRequested`, `StepRetried`,
 * `RetryIncomplete`, `RetryUnverified`, `BackUpRequested`, `BackedUp`,
 * `BackUpIncomplete`, `BackUpUnverified`), the two rollout events of a
 * review (`ReviewRolloutRecorded`, `ReviewRolloutMissing`) and a
 * `SessionClosed` whose close kind is `unconverged` (v0.2.0 design,
 * "Constraints"; dogfood-7, dogfood-8, dogfood-8b, dogfood-9); 3 for the
 * task review's three events, which v0.2.x does not decode
 * (`TaskReviewIntended`, `TaskReviewLaunched`, `TaskReviewRecorded`), for
 * `TaskRulingAdded`, `TaskReviewChecked` and a `RulingAdded` carrying
 * `fromTaskRuling` (dogfood-18 owner ruling 4); 1 for every other event. The match names every event tag, so a new
 * event fails to compile until it is classified here; a new value of a
 * closed vocabulary inside an older event needs its own case, as the
 * close kind has.
 */
export const formatNeeded = (event: ProjectEvent): LogFormat =>
  Match.valueTags(event, {
    Intended: formatOne,
    Launched: formatOne,
    Finished: formatOne,
    CommitRecorded: formatOne,
    Approved: formatOne,
    PreApproved: formatOne,
    Waived: formatOne,
    Released: formatOne,
    Adopted: formatOne,
    Reconciled: formatOne,
    ReviewQueued: formatOne,
    Unwound: formatOne,
    TrancheEnded: formatOne,
    LedgerBound: formatOne,
    WorktreeIntended: formatOne,
    WorktreeCreated: formatOne,
    Rebased: formatOne,
    BaseRequested: formatOne,
    UnwindRequested: formatOne,
    RestoreRequested: formatOne,
    RequestCompleted: formatOne,
    HoldCreated: formatOne,
    ProtectedReleased: formatOne,
    WaiverExpired: formatOne,
    SessionOpened: formatOne,
    ReportRecorded: formatOne,
    SnapshotTaken: formatOne,
    HandoffApproved: formatOne,
    HandoffRejected: formatOne,
    ReviewChecked: formatOne,
    StepEndedByOwner: formatOne,
    SessionClosed: closeFormat,
    BriefRecorded: formatOne,
    FindingsRecorded: formatTwo,
    RulingAdded: rulingFormat,
    FindingOverruled: formatTwo,
    RoundsGranted: formatTwo,
    SnapshotKept: formatTwo,
    RetryRequested: formatTwo,
    StepRetried: formatTwo,
    RetryIncomplete: formatTwo,
    RetryUnverified: formatTwo,
    BackUpRequested: formatTwo,
    BackedUp: formatTwo,
    BackUpIncomplete: formatTwo,
    BackUpUnverified: formatTwo,
    ReviewRolloutRecorded: formatTwo,
    ReviewRolloutMissing: formatTwo,
    TaskReviewIntended: formatThree,
    TaskReviewLaunched: formatThree,
    TaskReviewRecorded: formatThree,
    TaskRulingAdded: formatThree,
    TaskReviewChecked: formatThree,
  })

/** The highest of two formats. */
const higherFormat = (one: LogFormat, other: LogFormat): LogFormat =>
  other > one ? other : one

/**
 * The format a batch of `events` needs: the highest {@link formatNeeded}
 * among them, 1 for an empty batch.
 */
export const batchFormat = (events: ReadonlyArray<ProjectEvent>): LogFormat =>
  Arr.reduce(Arr.map(events, formatNeeded), formatOne(), higherFormat)

/**
 * The version an append raises a log at `present` to for a batch that
 * needs format `needed` (dogfood-17 owner ruling 1): `needed` when it is
 * at least 2 and above `present`, and none otherwise, so a batch of
 * format 1 leaves a log at 0 or 1 as it is, a v0.2 event never raises a
 * log at 2, and no append lowers a version. `present` is a version this
 * release appends to (0 up to {@link knownLogVersion}).
 */
export const raisedLogVersion = (
  present: number,
  needed: LogFormat,
): Option.Option<LogFormat> =>
  needed >= v02Format && needed > present ? Option.some(needed) : Option.none()

/**
 * The reason a store whose version reads `found`, below 0, is refused,
 * carried by the store's own error (`LedgerError` or `ProjectLogError`;
 * ruling P2).
 */
export const invalidVersionReason = (found: number): string =>
  `store format version ${String(found)} is not one tarlatan writes`

/**
 * The store at `path` is stamped with format version `found`, above the
 * version `known` this release knows for that store
 * ({@link knownLedgerVersion} or {@link knownLogVersion}). A newer
 * release wrote it, so no row was read, no table created and nothing
 * stamped. A writer usually refuses at its first check, on a read-only
 * connection, before any read-write connection opens. If a newer release
 * stamps the store after that check, the writer refuses at its second
 * check, inside its `BEGIN IMMEDIATE` transaction (owner ruling P1, step
 * 3). Its read-write connection is then already open in WAL mode, and the
 * transaction rolls back before the connection closes.
 */
export class StoreVersionNewer extends Schema.TaggedError<StoreVersionNewer>()(
  "StoreVersionNewer",
  {
    path: Schema.String,
    found: Schema.Int,
    known: Schema.Int,
  },
) {}
