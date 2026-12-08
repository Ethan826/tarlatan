// `tl await [<opId>] [--timeout <seconds>]` (dogfood-21; coordinator
// plumbing design, section 2): waits, reading the log read-only, until an
// operation's end record is in the log, and gives its result as the launch
// prints it. With an op id: it must name an intent (`AwaitOpNotFound`);
// an end already recorded is given and an owner's end refused at once,
// with no listing taken; an operation with no launcher start recorded is
// refused (`AwaitLauncherUnknown`) unless `--timeout` is given, when it is
// awaited with no listing at all. With none: the incomplete operations
// with a launcher start recorded are the candidates (`AwaitNothingRunning`
// with none, and no listing taken); exactly one UTC listing keeps those
// whose launcher is alive, and exactly one of them is awaited. In
// production it opens the log as `status` does: read-only, no lock,
// nothing created or written; but every read is its own transaction, so
// each sees every append committed before it began. Features decides
// whether a launcher is checked and which candidate is awaited; this
// module reads and acts on those decisions.
import { Array as Arr, Effect, Option } from "effect"
import {
  AwaitLivenessUnavailable,
  AwaitOpNotFound,
  AwaitStateMissing,
} from "../domain/await.ts"
import { LogPosition, type LoggedEvent } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import { UtcZone } from "../domain/launcher.ts"
import {
  candidatesToCheck,
  chosenCandidate,
} from "../features/await-candidates.ts"
import { checkedLauncher, operationNamed } from "../features/await-operation.ts"
import { readProcesses } from "../runtime/processes.ts"
import type { LogReader, VersionedEvents } from "../runtime/state-read-types.ts"
import { openLogReader } from "../runtime/state-read.ts"
import { checkNamed } from "../features/check-record.ts"
import { awaitCheck } from "./await-check.ts"
import { waitForEnd } from "./await-loop.ts"
import { type AwaitReads, endedIn, listedProcesses } from "./await-reads.ts"
import { readConfiguration } from "./production-target.ts"
import { busyTimeoutMillis } from "./status-ledger.ts"

/** The owner's words for `await`: the op id and the timeout, each optional. */
export interface AwaitOptions {
  readonly opId: Option.Option<OpId>
  readonly timeoutSeconds: Option.Option<number>
}

/** The project log's name in the state directory, as status opens it. */
const logFileName = "log.sqlite"

/**
 * Awaits the operation `options` names, or the one running (see the module
 * comment), over `reads`.
 */
export const awaitOperation = <E>(
  reads: AwaitReads<E>,
  options: AwaitOptions,
) =>
  Effect.gen(function* () {
    return yield* Option.match(options.opId, {
      onSome: (opId) => awaitNamed(reads, opId, options.timeoutSeconds),
      onNone: () => awaitRunning(reads, options.timeoutSeconds),
    })
  })

/**
 * Receives the production reads before `await` uses them and gives the
 * reads it uses. Production passes them on unchanged; a test wraps them
 * to learn when a read has returned, without changing what is read.
 */
export type ReadsObserver = <E>(
  reads: AwaitReads<E>,
) => Effect.Effect<AwaitReads<E>>

/**
 * {@link productionAwait} with its reads passed through `observe` first:
 * the same configuration, reader and reads, so a test of it exercises
 * production's own composition.
 */
export const productionAwaitObserved =
  (observe: ReadsObserver) => (configPath: string, options: AwaitOptions) =>
    Effect.flatMap(openAwaitLog(configPath), (log) =>
      Effect.flatMap(observe(productionReads(log)), (reads) =>
        awaitOperation(reads, options),
      ),
    )

/**
 * `await` in production for the configuration at `configPath`: the log
 * opened as `status` opens it (`openLogReader` with the busy timeout), a
 * log stamped newer than this release refused with its failure, and
 * `AwaitStateMissing` when the state directory holds no log; each log read
 * a fresh `versionedFrom(0)`, and each listing the production UTC one.
 */
export const productionAwait = productionAwaitObserved((reads) =>
  Effect.succeed(reads),
)

/**
 * The log `await` reads for the configuration at `configPath`, opened for
 * the scope as {@link productionAwait} opens it: read-only, no lock,
 * nothing created; `AwaitStateMissing` when the state directory holds no
 * log, and a log stamped newer than this release refused with its failure.
 */
const openAwaitLog = (configPath: string) =>
  Effect.gen(function* () {
    const { stateDir } = yield* readConfiguration(configPath)
    const reader = yield* openLogReader(
      `${stateDir}/${logFileName}`,
      busyTimeoutMillis,
    )
    return yield* Effect.fromOption(
      reader,
      () => new AwaitStateMissing({ stateDir }),
    )
  })

/**
 * The production reads over an opened log reader: each log read a fresh
 * `versionedFrom(0)`, and each listing the production UTC one.
 */
const productionReads = (log: LogReader) => ({
  readEvents: Effect.map(log.versionedFrom(LogPosition.make(0)), eventsOf),
  readListing: readProcesses(new UtcZone()),
})

/** The events of one read of the log, in log order. */
const eventsOf = (read: VersionedEvents) => Arr.map(read.events, eventOf)

/** A logged event's event. */
const eventOf = (logged: LoggedEvent) => logged.event

/**
 * `await <opId>`: see the module comment; an op id that names a check is
 * awaited as one (await-check.ts; dogfood-26 ruling 6).
 */
const awaitNamed = <E>(
  reads: AwaitReads<E>,
  opId: OpId,
  timeoutSeconds: Option.Option<number>,
) =>
  Effect.gen(function* () {
    const events = yield* reads.readEvents
    if (Option.isSome(checkNamed(events, opId)))
      return yield* awaitCheck(reads, opId, timeoutSeconds)
    const operation = yield* Effect.fromOption(
      operationNamed(events, opId),
      () => new AwaitOpNotFound({ opId }),
    )
    const ended = yield* endedIn(events, operation)
    if (Option.isSome(ended)) return ended.value
    const launcher = yield* Effect.fromResult(
      checkedLauncher(events, opId, timeoutSeconds),
    )
    return yield* waitForEnd(reads, operation, launcher, timeoutSeconds)
  })

/** `await` with no op id: see the module comment. */
const awaitRunning = <E>(
  reads: AwaitReads<E>,
  timeoutSeconds: Option.Option<number>,
) =>
  Effect.gen(function* () {
    const candidates = yield* Effect.fromResult(
      candidatesToCheck(yield* reads.readEvents),
    )
    const rows = yield* Effect.mapError(
      listedProcesses(reads),
      (failure) => new AwaitLivenessUnavailable({ reason: failure.reason }),
    )
    const chosen = yield* Effect.fromResult(chosenCandidate(candidates, rows))
    return yield* waitForEnd(
      reads,
      chosen.operation,
      Option.some(chosen.launcher),
      timeoutSeconds,
    )
  })
