// The status report's per-attempt facts: incomplete attempts, launch
// evidence and the integrity of recorded reports and briefs.
import { Array as Arr, Effect, Option, Result } from "effect"
import { Launched } from "../domain/events.ts"
import type { ReportRecorded } from "../domain/session-events.ts"
import { type SessionAttempt, SessionState } from "../domain/session-state.ts"
import { processEvidence } from "../features/process-evidence.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { decodePs } from "../format/ps.ts"
import { attemptBriefIntact } from "./brief-files.ts"
import { fileIntact, type RecordedDigests } from "./recorded-files.ts"
import {
  type BriefIntegrity,
  EvidenceUnavailable,
  type IncompleteAttempt,
  type LaunchEvidence,
  LaunchUnknown,
} from "./status-entries.ts"

/** The open session's recorded reports. */
export const reportsOf = (state: SessionState): ReadonlyArray<ReportRecorded> =>
  Option.match(openSessionOf(state), {
    onNone: () => Arr.empty(),
    onSome: (session) => session.reports,
  })

/** One incomplete attempt's operation and grant. */
export const incompleteAttempt = (
  attempt: SessionAttempt,
): IncompleteAttempt => ({
  opId: attempt.intent.opId,
  grantId: attempt.intent.grantId,
})

/**
 * One attempt with the evidence the listing gives about its launch, if one is
 * recorded.
 */
export const launchEvidence = (
  attempt: SessionAttempt,
  listing: Result.Result<string, { readonly reason: string }>,
): LaunchEvidence => ({
  opId: attempt.intent.opId,
  finished: Option.isSome(attempt.finished),
  launched: attempt.launched,
  evidence: Option.match(attempt.launched, {
    onNone: () => new LaunchUnknown(),
    onSome: (launch) => evidenceFor(launch, listing),
  }),
})

/** The open session's attempts. */
export const attemptsOf = (
  state: SessionState,
): ReadonlyArray<SessionAttempt> =>
  Option.match(openSessionOf(state), {
    onNone: () => Arr.empty(),
    onSome: (session) => session.attempts,
  })

/**
 * Whether an attempt's brief is recorded and present with its recorded hash.
 */
export const briefIntegrityOf = (
  digests: RecordedDigests,
  attempt: SessionAttempt,
) =>
  Effect.map(
    attemptBriefIntact(digests, attempt),
    (briefIntact): BriefIntegrity => ({
      opId: attempt.intent.opId,
      briefIntact,
    }),
  )

/** Whether a report's two files are present with their recorded hashes. */
export const integrityOf = (digests: RecordedDigests, report: ReportRecorded) =>
  Effect.all({
    opId: Effect.succeed(report.opId),
    rawIntact: fileIntact(digests, report.rawPath, report.rawSha256),
    handoffIntact: fileIntact(
      digests,
      report.handoffPath,
      report.handoffSha256,
    ),
  })

/** The evidence for a recorded launch, or why there is none. */
const evidenceFor = (
  launch: Launched,
  listing: Result.Result<string, { readonly reason: string }>,
) =>
  Result.match(
    Result.flatMap(
      Result.mapError(listing, (failed) => failed.reason),
      decodedRows,
    ),
    {
      onFailure: (reason) => new EvidenceUnavailable({ reason }),
      onSuccess: (rows) =>
        processEvidence(
          {
            pid: launch.pgid,
            pgid: launch.pgid,
            startedAt: launch.leaderStartedAt,
          },
          rows,
        ),
    },
  )

/** The listing's rows, or why it does not decode. */
const decodedRows = (text: string) =>
  Result.mapError(decodePs(text), (failed) => failed.reason)
