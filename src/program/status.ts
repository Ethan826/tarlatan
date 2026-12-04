// `status` (plan "Commands and their prerequisites", "Process evidence"):
// shows the session state, every incomplete attempt with its grant, the
// holds in place, the armed waivers, the pin check of each client, the
// worktree check, a HEAD that moved from the open session's base (owner
// ruling of 2026-11-23), the open session's correction limit (v0.2.0),
// its line with the corrections counted and the restore it is held by,
// with the result's paths, messages or reason (dogfood-8b), the last
// attempt when Claude's usage limit cut it off, with the `back-up` that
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
import { Effect } from "effect"
import { lineOf } from "../features/session-line.ts"
import { foldSession } from "../features/session.ts"
import { headedReading, readLog } from "./command-start.ts"
import { digestsOf, type RecordedDigests } from "./recorded-files.ts"
import type { StatusContext } from "./status-context.ts"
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

export { StatusReport } from "./status-report.ts"
export type { StatusObserved } from "./status-report.ts"
export {
  evidenceCaveat,
  EvidenceUnavailable,
  LaunchUnknown,
  IncompleteAttempt,
  LaunchEvidence,
  ReportIntegrity,
  BriefIntegrity,
  KeptRefsListed,
  KeptRefsIncomplete,
  KeptRefsSkipped,
  KeptRefsStatus,
  WorktreeStatus,
} from "./status-entries.ts"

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
    return {
      report,
      events: reads.read.events,
      head: reads.worktree.head,
      line: reads.line,
      awaitedReview: reads.awaited,
    } satisfies StatusObserved
  })

/**
 * The reads a status makes once: the log and its fold, the worktree check
 * (a check that could not run is still an answer), the process listing and
 * the ledger, then the session line and the awaited review folded from them.
 */
const statusReads = (context: StatusContext) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const fold = foldSession(read.events)
    const worktree = yield* Effect.catch(
      headedReading(context, read.events),
      unrunCheck,
    )
    const listing = yield* Effect.result(context.capabilities.readProcesses())
    const ledger = yield* context.capabilities.ledgerRows
    const line = lineOf(read.events)
    return {
      read,
      fold,
      worktree,
      listing,
      ledger,
      line,
      openLine: openSessionLine(fold.state, line),
      awaited: awaitedReviewIn(fold.state, line),
    } satisfies StatusReads
  })
