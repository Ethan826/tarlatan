// The fields of a status report, built from one read of the log, the
// worktree, the process listing and the ledger, grouped by what they show.
import { Array as Arr, Effect, Option, Result } from "effect"
import { Clients } from "../domain/clients.ts"
import type { LedgerSnapshot } from "../domain/ledger.ts"
import type { AwaitedReview } from "../domain/next.ts"
import type { SessionFold } from "../domain/session-state.ts"
import { movedHead } from "../features/command-refusals.ts"
import { correctionLimit } from "../features/correction-limit.ts"
import { attemptsWithoutEndTree } from "../features/kept-refs.ts"
import {
  keptSnapshotsIn,
  targetsWithoutKeptTree,
} from "../features/kept-trees.ts"
import { rateLimitedAt } from "../features/rate-limited.ts"
import { lineReport } from "../features/session-line-targets.ts"
import { type SessionLine } from "../features/session-line-model.ts"
import { incompleteOf, openSessionOf } from "../features/session-phases.ts"
import { rateLimitedReport } from "../format/back-up-command.ts"
import { snapshotCoverage } from "../format/brief.ts"
import { holdsFrom, type LogRead, pinReading } from "./command-start.ts"
import { type WorktreeReading } from "./worktree-reading.ts"
import type { RecordedDigests } from "./recorded-files.ts"
import type { StatusContext } from "./status-context.ts"
import {
  attemptsOf,
  briefIntegrityOf,
  incompleteAttempt,
  integrityOf,
  launchEvidence,
  reportsOf,
} from "./status-integrity.ts"
import { evidenceCaveat } from "./status-entries.ts"
import {
  checkOf,
  keptRefsOf,
  type openSessionLine,
} from "./status-session-reads.ts"
import { reviewProfileStatus, reviewRolloutStatuses } from "./status-review.ts"

/** What one status read found, before any field of the report is built. */
export interface StatusReads {
  readonly read: LogRead
  readonly fold: SessionFold
  readonly worktree: WorktreeReading
  readonly listing: Result.Result<string, { readonly reason: string }>
  readonly ledger: Option.Option<LedgerSnapshot>
  readonly line: Option.Option<SessionLine>
  readonly openLine: ReturnType<typeof openSessionLine>
  readonly awaited: Option.Option<AwaitedReview>
}

/**
 * The fields from the session's state, ledger and clients: its attempts,
 * the holds in place, the armed waivers and each client's pin check.
 */
export const sessionFields = (context: StatusContext, reads: StatusReads) =>
  Effect.gen(function* () {
    const { read, fold, listing, ledger } = reads
    return {
      state: fold.state,
      ledgerFound: Option.isSome(ledger),
      incomplete: Arr.map(incompleteOf(fold.state), incompleteAttempt),
      launches: Arr.map(attemptsOf(fold.state), (attempt) =>
        launchEvidence(attempt, listing),
      ),
      holds: yield* holdsFrom(
        context,
        read,
        Option.getOrElse(ledger, () => ({ entries: [] })),
      ),
      armedWaivers: fold.armedWaivers,
      pinsMatch: {
        [Clients.Claude]: yield* pinReading(context, Clients.Claude),
        [Clients.Codex]: yield* pinReading(context, Clients.Codex),
      },
    }
  })

/** The fields from the startup worktree check: its verdict and a moved HEAD. */
export const worktreeFields = (reads: StatusReads) => ({
  worktree: Result.match(reads.worktree.verdict, {
    onSuccess: (head) => ({ passed: true, detail: head }),
    onFailure: (reason) => ({ passed: false, detail: reason }),
  }),
  headMoved: movedHead(reads.fold.state, reads.worktree.head),
})

/**
 * The fields from the open session's line: the correction limit, the line,
 * the held restore, the rate-limited attempt and the awaited findings.
 */
export const lineFields = (reads: StatusReads) => {
  const { fold, openLine, awaited } = reads
  return {
    correctionLimit: Option.map(openSessionOf(fold.state), correctionLimit),
    line: Option.map(openLine, ({ session, line }) =>
      lineReport(line, correctionLimit(session)),
    ),
    heldRestore: Option.flatMap(
      openSessionOf(fold.state),
      (session) => session.heldRestore,
    ),
    rateLimited: Option.map(
      Option.flatMap(openLine, ({ line }) => rateLimitedAt(line)),
      rateLimitedReport,
    ),
    awaitedFindings: Option.match(awaited, {
      onNone: () => [],
      onSome: (review) => review.findings,
    }),
  }
}

/**
 * The fields from the kept refs and the recorded files: the kept refs, the
 * attempts with no kept tree, and the integrity of each report and brief.
 */
export const recordFields = (
  context: StatusContext,
  digests: RecordedDigests,
  reads: StatusReads,
) =>
  Effect.gen(function* () {
    const { read, fold } = reads
    return {
      keptRefs: yield* keptRefsOf(context, read.events),
      noKeptEndTree: Option.match(openSessionOf(fold.state), {
        onNone: () => [],
        onSome: (session) =>
          attemptsWithoutEndTree(session, keptSnapshotsIn(read.events)),
      }),
      noKeptBackUpTree: Option.match(openSessionOf(fold.state), {
        onNone: () => [],
        onSome: (session) =>
          targetsWithoutKeptTree(session, keptSnapshotsIn(read.events)),
      }),
      reports: yield* Effect.forEach(reportsOf(fold.state), (report) =>
        integrityOf(digests, report),
      ),
      briefs: yield* Effect.forEach(attemptsOf(fold.state), (attempt) =>
        briefIntegrityOf(digests, attempt),
      ),
    }
  })

/**
 * The fields about the review: the profile's pin check, each review's
 * rollout, the session's task review check and the standing statements.
 */
export const reviewFields = (
  context: StatusContext,
  digests: RecordedDigests,
  reads: StatusReads,
) =>
  Effect.gen(function* () {
    const { read, fold } = reads
    return {
      reviewProfile: reviewProfileStatus(context.settings.pins),
      rollouts: yield* reviewRolloutStatuses(
        digests,
        openSessionOf(fold.state),
        read.events,
      ),
      taskReviewCheck: Option.flatMap(openSessionOf(fold.state), (session) =>
        checkOf(read.events, session),
      ),
      evidenceCaveat,
      coverage: snapshotCoverage,
    }
  })
