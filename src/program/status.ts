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
// check as its open recorded it (dogfood-18), the
// snapshot coverage statement, and the advisory process evidence for
// every attempt of the open session, finished ones included. It runs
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
import type { Adopted } from "./status-log-reads.ts"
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
 * {@link statusObservedWith}'s result with the log read it adopted
 * (`LogRead.logged`), by which production reports that read's store version
 * (correction 6, F1 of review mxezsfjl-askovh).
 */
export const statusAdoptedWith = (
  context: StatusContext,
  digests: RecordedDigests,
) =>
  Effect.gen(function* () {
    const reads = yield* statusReads(context)
    const report = {
      ...(yield* sessionFields(context, reads)),
      ...worktreeFields(reads),
      ...lineFields(reads),
      ...(yield* recordFields(context, digests, reads)),
      ...(yield* reviewFields(context, digests, reads)),
    } satisfies StatusReport
    const observed = {
      report,
      events: reads.read.events,
      checkListing: reads.checkListing,
      checksConfigured: Option.isSome(context.settings.checks),
      head: reads.worktree.head,
      line: reads.line,
      awaitedReview: reads.awaited,
    } satisfies StatusObserved
    return {
      result: observed,
      logged: reads.read.logged,
    } satisfies Adopted<StatusObserved>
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
