// The project log as production `status` and `next` read it (correction 6,
// F1 of review mxezsfjl-askovh). The first read is the one status takes
// before it builds its context; every later read, such as the liveness
// reread of `judgedLogRead`, is a fresh deferred read transaction of the
// same read-only reader, so it sees what was committed since and never
// takes the write lock. Each read keeps the version its own snapshot's
// header read, so status reports the version of the read it adopted, and
// everything it returns comes from one snapshot (review finding F6).
import { Array as Arr, Effect, Option, Ref } from "effect"
import type {
  LoggedEvent,
  LogPosition,
  ProjectLogError,
} from "../domain/events.ts"
import type { StoreVersionNewer } from "../domain/store-version.ts"
import type { LogReader, VersionedEvents } from "../runtime/state-read-types.ts"
import type { StatusLog } from "./status-context.ts"

/**
 * What a build over status's context gives back: its result and the log
 * read it adopted (`LogRead.logged`), whose version status reports.
 */
export interface Adopted<A> {
  readonly result: A
  readonly logged: ReadonlyArray<LoggedEvent>
}

/** Status's log over one reader, with the version of each read it gave. */
export interface StatusLogReads {
  /** The log `status` reads: the first read, then fresh reads. */
  readonly log: StatusLog
  /**
   * The version the snapshot of `logged` read, `logged` being the events
   * one of {@link StatusLogReads.log}'s reads gave; the first read's
   * version when `logged` came from none of them, which status, adopting
   * one of its own reads, never gives.
   */
  readonly versionOf: (
    logged: ReadonlyArray<LoggedEvent>,
  ) => Effect.Effect<number>
}

/**
 * The read-only reader status's later reads are taken from: each
 * `versionedFrom` is one deferred read transaction, its events with the
 * version its snapshot's header read.
 */
export type Reader = Pick<LogReader, "versionedFrom">

/**
 * The events of `events` after `position`, as the log's `readFrom` gives
 * them, so a read taken once can serve a read from any position (review
 * finding F6).
 */
export const eventsAfter = (
  events: ReadonlyArray<LoggedEvent>,
  position: LogPosition,
): ReadonlyArray<LoggedEvent> =>
  Arr.filter(events, (entry) => entry.position > position)

/**
 * Status's log over `reader`, whose first read, `first`, is served once
 * (after `position`, as `readFrom` gives it) and every later read taken
 * afresh from `reader` (see the module comment). Each read is kept with
 * its version, keyed by the very array it gave.
 */
export const statusLogReads = (
  reader: Reader,
  first: VersionedEvents,
): Effect.Effect<StatusLogReads> =>
  Effect.map(
    Effect.zip(
      Ref.make(Option.some(first)),
      Ref.make<ReadonlyArray<VersionedEvents>>(Arr.empty()),
    ),
    ([unserved, given]) => ({
      log: { readFrom: readKept(reader, unserved, given) },
      versionOf: versionIn(given, first.version),
    }),
  )

/** `readFrom` over {@link readAt}, each read kept in `given`. */
const readKept =
  (
    reader: Reader,
    unserved: Ref.Ref<Option.Option<VersionedEvents>>,
    given: Ref.Ref<ReadonlyArray<VersionedEvents>>,
  ) =>
  (position: LogPosition) =>
    Effect.map(
      Effect.tap(readAt(reader, unserved, position), (read) =>
        Ref.update(given, Arr.append(read)),
      ),
      (read) => read.events,
    )

/**
 * The version of the read in `given` that gave `logged`, else `fallback`
 * (see {@link StatusLogReads.versionOf}).
 */
const versionIn =
  (given: Ref.Ref<ReadonlyArray<VersionedEvents>>, fallback: number) =>
  (logged: ReadonlyArray<LoggedEvent>) =>
    Effect.map(Ref.get(given), (reads) =>
      Option.getOrElse(
        Option.map(
          Arr.findFirst(reads, (read) => read.events === logged),
          (read) => read.version,
        ),
        () => fallback,
      ),
    )

/**
 * One read after `position`: the first read when it has not been served
 * yet, else a fresh read of `reader`.
 */
const readAt = (
  reader: Reader,
  unserved: Ref.Ref<Option.Option<VersionedEvents>>,
  position: LogPosition,
): Effect.Effect<VersionedEvents, ProjectLogError | StoreVersionNewer> =>
  Effect.flatMap(Ref.getAndSet(unserved, Option.none()), (pending) =>
    Option.match(pending, {
      onNone: () => reader.versionedFrom(position),
      onSome: (read) =>
        Effect.succeed({
          version: read.version,
          events: eventsAfter(read.events, position),
        }),
    }),
  )
