// `status` (plan "Commands and their prerequisites", "Process evidence"):
// shows the session state, every incomplete attempt with its grant, the
// holds in place, the armed waivers, the pin check of each client, the
// worktree check, a HEAD that moved from the open session's base (owner
// ruling of 2026-11-23), the open session's correction limit (v0.2.0),
// its line with the corrections counted and the restore it is held by,
// with the result's paths, messages or reason (dogfood-8b), the last
// attempt when a client's usage limit cut it off, with the `back-up` that
// goes on (dogfood-13), the back-up
// targets in the state's `backUpTargets` and those whose restored tree was
// not kept (dogfood-8c),
// every ref under `refs/tarlatan/` by session with orphans marked, or why
// that listing was skipped, and the open session's attempts with no kept
// end tree (dogfood-8), the integrity of each recorded report and brief,
// the review profile's pin check and each review's rollout record
// (dogfood-9, status-review.ts), the open session's own task-review
// check as its open recorded it (dogfood-18), the latest review when its
// reviewer stopped it, with the reason and the recovery (dogfood-32), the
// snapshot coverage statement, the advisory process evidence for
// every attempt of the open session, finished ones included, and what
// became of every finding of it (dogfood-54, status-finding-ledger.ts,
// each handoff the ledger needs read once for every use). It runs
// over a `StatusContext`, which holds reads only: no lock, no ledger
// transaction that takes the write lock, and nothing that publishes or
// appends (review item B11). So it works while another command runs and
// whatever else is broken.
import { Effect, Option } from "effect"
import { LocalZone } from "../domain/launcher.ts"
import { lineOf } from "../features/session-line.ts"
import { foldSession } from "../features/session.ts"
import { readLog } from "./command-start.ts"
import { judgedLogRead } from "./status-check-state.ts"
import { headedReading } from "./worktree-reading.ts"
import { digestsOf, type RecordedDigests } from "./recorded-files.ts"
import type { StatusContext } from "./status-context.ts"
import {
  incompleteReviewFrom,
  presentFindingsFile,
  type StoppedHandoff,
  stoppedHandoffOf,
  withFindingsRecovery,
  withStoppedHandoff,
} from "./status-incomplete-review.ts"
import {
  digestsWithStopped,
  readerReusing,
  type StoppedReading,
  stoppedReadingOf,
  stoppedReviewSeen,
} from "./stopped-review-observed.ts"
import type { Adopted } from "./status-log-reads.ts"
import {
  digestsOnce,
  ledgerHandoffReads,
  openFindingLedger,
  readingOnce,
} from "./status-finding-ledger.ts"
import {
  recordFields,
  reviewFields,
  sessionFields,
  lineFields,
  worktreeFields,
  type StatusReads,
} from "./status-fields.ts"
import {
  awaitedReviewIn,
  openSessionLine,
  unrunCheck,
} from "./status-session-reads.ts"
import { type StatusObserved, StatusReport } from "./status-report.ts"

/**
 * Builds the status report (see the module comment) from reads alone.
 * A missing ledger reads as no rows, and `ledgerFound` says so. Fails
 * only when the log or the ledger cannot be read.
 */
export const status = (context: StatusContext) =>
  Effect.map(statusObserved(context), (observed) => observed.report)

/**
 * {@link status}'s reads and report, with the events and the HEAD it read
 * beside the report (see {@link StatusObserved}); the same reads, made
 * once.
 */
export const statusObserved = (context: StatusContext) =>
  statusObservedWith(context, digestsOf(context))

/**
 * {@link statusObserved} with the recorded files judged by `digests`
 * (dogfood-14 review 3 F3): `next` passes digests it keeps per path, so
 * the integrity lists here and its own `reportsIntact` and `briefsIntact`
 * judge one read of each file, and no file's bytes outlive its hashing.
 */
export const statusObservedWith = (
  context: StatusContext,
  digests: RecordedDigests,
) => Effect.map(statusAdoptedWith(context, digests), (read) => read.result)

/**
 * {@link statusAdoptedWith}'s result: the adopted read, and the digests
 * the report was judged by, `digests` with a stopped review's handoff
 * judged by status's one read of it (F4 of review mxg5wfhv-semdxg), so a
 * caller that judges the files again, as `next` does, sees that read.
 */
export interface JudgedAdopted extends Adopted<StatusObserved> {
  readonly digests: RecordedDigests
}

/**
 * {@link statusObservedWith}'s result with the log read it adopted
 * (`LogRead.logged`), by which production reports that read's store version
 * (correction 6, F1 of review mxezsfjl-askovh), and the digests it judged
 * the recorded files by.
 */
export const statusAdoptedWith = (
  context: StatusContext,
  digests: RecordedDigests,
) =>
  Effect.gen(function* () {
    const reads = yield* statusReads(context)
    const stops = yield* stoppedReads(context, reads, digests)
    const { awaited, stopped, judged } = stops
    const report = {
      ...(yield* sessionFields(context, reads)),
      ...worktreeFields(reads),
      ...lineFields(reads),
      incompleteReview: yield* incompleteReviewShown(context, stopped),
      ...(yield* recordFields(context, judged, reads)),
      ...(yield* reviewFields(context, judged, reads)),
      findingLedger: yield* openFindingLedger(context, stops.once),
    } satisfies StatusReport
    const observed = {
      report,
      events: reads.read.events,
      checkListing: reads.checkListing,
      checksConfigured: Option.isSome(context.settings.checks),
      head: reads.worktree.head,
      line: reads.line,
      awaitedReview: reads.awaited,
      stoppedReview: stoppedReviewSeen(awaited),
    } satisfies StatusObserved
    const { logged } = reads.read
    return { result: observed, logged, digests: judged } satisfies JudgedAdopted
  })

/**
 * Status's reads of handoffs: `once`, each the finding ledger reads, read
 * once first (dogfood-54 ruling 7), which answers every later read of a
 * regular file it read; `awaited`, the awaited unusable review's, read
 * once for `correct`'s fact (dogfood-34; F2 of review mxgu14uj-is0agc);
 * `stopped`, the line's stopped review's, which reuses that read when it
 * is the same handoff; and `judged`, `digests` with every handoff answered
 * by those reads.
 */
const stoppedReads = (
  context: StatusContext,
  reads: Effect.Success<ReturnType<typeof statusReads>>,
  digests: RecordedDigests,
) =>
  Effect.gen(function* () {
    const once = yield* ledgerHandoffReads(context, reads.read.logged)
    const onceRead = readingOnce(context, once)
    const awaited = yield* stoppedReadingOf(onceRead, reads.fold.state)
    const stopped = yield* stoppedHandoffOf(reusing(onceRead, awaited), reads)
    const judged = digestsWithStopped(
      withStoppedHandoff(digestsOnce(digests, once), stopped),
      awaited,
    )
    return { awaited, stopped, judged, once }
  })

/**
 * `context`'s state files for status's read of the line's stopped review,
 * the awaited review's handoff answered by `awaited`, the one read of it
 * (F2 of review mxgu14uj-is0agc): the same review on the line is not read
 * twice, and a missing file reads as `read` fails on one.
 */
const reusing = (context: StatusContext, awaited: StoppedReading) => ({
  capabilities: {
    stateFiles: readerReusing(context.capabilities.stateFiles, awaited),
  },
})

/**
 * The reads a status makes once: the log, read again when its checks were
 * judged against a stale holder (`judgedLogRead`), and the fold of the read
 * adopted, so the state, the line, the awaited review and the check facts
 * all come from one log position (C2 of dogfood-27); the worktree check (a
 * check that could not run is still an answer), the process listing and
 * the ledger, then the session line and the awaited review folded from
 * them.
 */
const statusReads = (context: StatusContext) =>
  Effect.gen(function* () {
    const judged = yield* adoptedRead(context)
    const { read } = judged
    const fold = foldSession(read.events)
    const worktree = yield* Effect.catch(
      headedReading(context, read.events),
      unrunCheck,
    )
    const listing = yield* Effect.result(
      context.capabilities.readProcesses(new LocalZone()),
    )
    const ledger = yield* context.capabilities.ledgerRows
    const line = lineOf(read.events)
    return {
      read,
      checkListing: judged.listing,
      fold,
      worktree,
      listing,
      ledger,
      line,
      openLine: openSessionLine(fold.state, line),
      awaited: awaitedReviewIn(fold.state, line),
    } satisfies StatusReads
  })

/**
 * The incomplete review status shows from `stopped`, its one read of the
 * stopped review's handoff: its findings file named only when a regular
 * file is there (owner ruling R5 of dogfood-33), then the recovery naming
 * the correction from that file too (dogfood-34 ruling 9).
 */
const incompleteReviewShown = (
  context: StatusContext,
  stopped: Option.Option<StoppedHandoff>,
) =>
  Effect.map(
    presentFindingsFile(context.capabilities.regularFilePresent)(
      incompleteReviewFrom(stopped),
    ),
    withFindingsRecovery(stopped),
  )

/**
 * The read of the log status adopts, with the listing its checks are
 * judged by: the first read, or the log read again when that listing was
 * judged against a stale holder (`judgedLogRead`).
 */
const adoptedRead = (context: StatusContext) =>
  Effect.flatMap(readLog(context.capabilities.log), (first) =>
    judgedLogRead(
      context.capabilities.readProcesses,
      readLog(context.capabilities.log),
      first,
    ),
  )
