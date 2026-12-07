// The fields of a status report, built from one read of the log, the
// worktree, the process listing and the ledger, grouped by what they show.
import { sessionDeletions } from "../features/protected-paths.ts"
import type { PinsMatch } from "./status-report.ts"
import { Array as Arr, Effect, Option, Record, Result } from "effect"
import { pinOf } from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import type { LedgerSnapshot } from "../domain/ledger.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { BackUpTarget } from "../domain/session-commands.ts"
import type { AwaitedReview } from "../domain/next.ts"
import type {
  SessionAttempt,
  SessionFold,
  SessionState,
} from "../domain/session-state.ts"
import { movedHead } from "../features/command-refusals.ts"
import { correctionLimit } from "../features/correction-limit.ts"
import { attemptsWithoutEndTree } from "../features/kept-refs.ts"
import {
  keptSnapshotsIn,
  targetsWithoutKeptTree,
} from "../features/kept-trees.ts"
import { rateLimitedAt } from "../features/rate-limited.ts"
import { lineReport } from "../features/session-line-report.ts"
import { type SessionLine } from "../features/session-line-model.ts"
import { incompleteOf, openSessionOf } from "../features/session-phases.ts"
import {
  type CostedAttempt,
  sessionCosts,
} from "../features/step-cost-totals.ts"
import { rateLimitedReport } from "../format/back-up-command.ts"
import { snapshotCoverage } from "../format/brief.ts"
import {
  holdsFrom,
  type LogRead,
  pinReading,
  readLog,
} from "./command-start.ts"
import { type WorktreeReading } from "./worktree-reading.ts"
import type { RecordedDigests } from "./recorded-files.ts"
import { changeStatuses } from "./status-changes.ts"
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
import {
  editingProfileStatus,
  reviewProfileStatus,
  reviewRolloutStatuses,
} from "./status-review.ts"
import { stateWithRereadChecks } from "./status-check-state.ts"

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
 * the holds in place, the armed waivers and each client's pin check. The
 * state's open session carries its checks (status-check-state.ts), judged
 * again over a later read of the log when the listing was judged against a
 * stale holder.
 */
export const sessionFields = (context: StatusContext, reads: StatusReads) =>
  Effect.gen(function* () {
    const { read, fold, listing, ledger } = reads
    return {
      state: yield* stateWithRereadChecks(
        context.capabilities.readProcesses,
        Effect.map(readLog(context.capabilities.log), eventsOf),
        read.events,
        fold.state,
      ),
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
      pinsMatch: yield* pinsMatchOf(context),
    }
  })

/** The events of one read of the log. */
const eventsOf = (read: LogRead): ReadonlyArray<ProjectEvent> => read.events

/**
 * Each pinned client's pin check; a client with no pin configured is left
 * out and its version is not read, so a Codex-only configuration shows no
 * Claude line and starts no `claude` (client-pins.ts).
 */
const pinsMatchOf = (context: StatusContext) =>
  Effect.map(
    Effect.forEach(
      Arr.filter(Record.values(Clients), (client) =>
        Option.isSome(pinOf(context.settings.pins, client)),
      ),
      (client) =>
        Effect.map(
          pinReading(context, client),
          (matches) => [client, matches] as const,
        ),
    ),
    (entries): PinsMatch => Record.fromEntries(entries),
  )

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
 * attempts with no kept tree, the integrity of each report and brief, the
 * open session's costs (dogfood-20 owner ruling 6) and its logged changes
 * with their patches' integrity (dogfood-22 owner ruling 11).
 */
export const recordFields = (
  context: StatusContext,
  digests: RecordedDigests,
  reads: StatusReads,
) =>
  Effect.gen(function* () {
    const { read, fold, openLine } = reads
    return {
      keptRefs: yield* keptRefsOf(context, read.events),
      noKeptEndTree: Option.match(openSessionOf(fold.state), {
        onNone: () => [],
        onSome: (session) =>
          attemptsWithoutEndTree(session, keptSnapshotsIn(read.events)),
      }),
      noKeptBackUpTree: noKeptBackUpTreeOf(openLine, read.events),
      reports: yield* Effect.forEach(reportsOf(fold.state), (report) =>
        integrityOf(digests, report),
      ),
      briefs: yield* Effect.forEach(attemptsOf(fold.state), (attempt) =>
        briefIntegrityOf(digests, attempt),
      ),
      costs: sessionCosts(openAttempts(fold.state), read.events),
      changes: yield* changeStatuses(digests, fold.state, read.events),
      deletions: Option.match(openSessionOf(fold.state), {
        onNone: () => [],
        onSome: (session) =>
          sessionDeletions(read.events, session.opened.sessionId),
      }),
    }
  })

/**
 * Status's `noKeptBackUpTree`: the open session's back-up targets whose
 * tree a back-up would restore was not kept, by the lookup `back-up`
 * itself asks (`targetsWithoutKeptTree`); none with no session open.
 * Exported so C9's property checks it at every generated prefix (finding
 * F4 of review mxdipt2p-ex8mkr).
 */
export const noKeptBackUpTreeOf = (
  openLine: ReturnType<typeof openSessionLine>,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<BackUpTarget> =>
  Option.match(openLine, {
    onNone: () => [],
    onSome: ({ session, line }) =>
      targetsWithoutKeptTree(session, line, keptSnapshotsIn(events)),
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
      editingProfile: editingProfileStatus(context.settings.pins),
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

/**
 * The open session's attempts, in log order, with each one's role and
 * client from its `Intended`; none with no session open, so an earlier
 * session's attempt is counted nowhere.
 */
const openAttempts = (state: SessionState): ReadonlyArray<CostedAttempt> =>
  Option.match(openSessionOf(state), {
    onNone: () => [],
    onSome: (session) => Arr.map(session.attempts, costedAttempt),
  })

/** An attempt's op, role and client. */
const costedAttempt = (attempt: SessionAttempt): CostedAttempt => ({
  opId: attempt.intent.opId,
  role: attempt.intent.step.role,
  client: attempt.intent.client,
})
