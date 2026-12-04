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
import { Array as Arr, Effect, Formatter, Option, Result, Schema } from "effect"
import { Client, Clients } from "../domain/clients.ts"
import {
  Launched,
  type ProjectEvent,
  TaskReviewChecked,
} from "../domain/events.ts"
import { Hold } from "../domain/holds.ts"
import { GrantId, OpId, type Revision } from "../domain/ids.ts"
import { SessionKeptRefs } from "../domain/kept-snapshots.ts"
import { AwaitedFinding, type AwaitedReview } from "../domain/next.ts"
import { ProcessEvidence } from "../domain/process.ts"
import { BackUpTarget } from "../domain/session.ts"
import type { ReportRecorded } from "../domain/session-events.ts"
import { RateLimitedReport } from "../domain/rate-limited-attempt.ts"
import {
  ArmedWaivers,
  HeldRestore,
  LineReport,
  type OpenSession,
  type SessionAttempt,
  SessionState,
} from "../domain/session-state.ts"
import { HeadMoved, movedHead } from "../features/command-refusals.ts"
import { correctionLimit } from "../features/command-rules.ts"
import {
  attemptsWithoutEndTree,
  keptRefsBySession,
} from "../features/kept-refs.ts"
import {
  keptSnapshotsIn,
  targetsWithoutKeptTree,
} from "../features/kept-trees.ts"
import { awaitedReview, awaitedReviewOf } from "../features/next.ts"
import { processEvidence } from "../features/process-evidence.ts"
import { rateLimitedAt } from "../features/rate-limited.ts"
import {
  lineOf,
  lineReport,
  type SessionLine,
} from "../features/session-line.ts"
import { incompleteOf, openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { rateLimitedReport } from "../format/back-up-command.ts"
import { snapshotCoverage } from "../format/brief.ts"
import { decodePs } from "../format/ps.ts"
import {
  headedReading,
  holdsFrom,
  pinReading,
  readLog,
  recordedWorktree,
  type WorktreeReading,
} from "./command-start.ts"
import { attemptBriefIntact } from "./brief-files.ts"
import {
  digestsOf,
  fileIntact,
  type RecordedDigests,
} from "./recorded-files.ts"
import { UnreadAtHead, type WorktreeCheckUnrun } from "./session-context.ts"
import type { StatusContext } from "./status-context.ts"
import {
  ReviewProfileStatus,
  reviewProfileStatus,
  ReviewRolloutStatus,
  reviewRolloutStatuses,
} from "./status-review.ts"

/** What `status` says about process evidence every time it shows some (plan "Process evidence"). */
export const evidenceCaveat =
  "Advisory evidence, not proof: a listed group may be an unrelated one reusing the id, " +
  "a descendant that left the group is not listed, and nothing listed does not establish " +
  "that the client's processes stopped. An attempt with no recorded launch may still have " +
  "started, since the client is spawned before its launch is recorded. Tarlatan never signals."

/** The process listing could not be read or decoded; `reason` says why. */
export class EvidenceUnavailable extends Schema.TaggedClass<EvidenceUnavailable>()(
  "EvidenceUnavailable",
  {
    reason: Schema.String,
  },
) {}

/**
 * The attempt has no `Launched` (review item B12). The client is spawned
 * before batch L is appended, so it may have started and may still run:
 * whether it did is unknown, and no process group was recorded to list.
 */
export class LaunchUnknown extends Schema.TaggedClass<LaunchUnknown>()(
  "LaunchUnknown",
  {},
) {}

/** One incomplete attempt: its operation and its grant, which `step-ended` names. */
export const IncompleteAttempt = Schema.Struct({ opId: OpId, grantId: GrantId })
/** One incomplete attempt in a status report; see {@link IncompleteAttempt}. */
export type IncompleteAttempt = typeof IncompleteAttempt.Type

/**
 * The advisory evidence for one attempt of the open session, finished or
 * not (review item B12): a leader's normal exit does not show that its
 * descendants stopped, so a finished attempt's group is listed too.
 */
export const LaunchEvidence = Schema.Struct({
  opId: OpId,
  finished: Schema.Boolean,
  launched: Schema.Option(Launched),
  evidence: Schema.Union([ProcessEvidence, EvidenceUnavailable, LaunchUnknown]),
})
/** One attempt's evidence in a status report; see {@link LaunchEvidence}. */
export type LaunchEvidence = typeof LaunchEvidence.Type

/** Whether one recorded report's files are present with their recorded hashes. */
export const ReportIntegrity = Schema.Struct({
  opId: OpId,
  rawIntact: Schema.Boolean,
  handoffIntact: Schema.Boolean,
})
/** One report's integrity; see {@link ReportIntegrity}. */
export type ReportIntegrity = typeof ReportIntegrity.Type

/**
 * Whether one attempt's brief is recorded with its file present at the
 * recorded hash (review item B14); an attempt with no brief recorded is
 * not intact.
 */
export const BriefIntegrity = Schema.Struct({
  opId: OpId,
  briefIntact: Schema.Boolean,
})
/** One brief's integrity; see {@link BriefIntegrity}. */
export type BriefIntegrity = typeof BriefIntegrity.Type

/**
 * Every ref under `refs/tarlatan/` in the recorded worktree's repository,
 * grouped by session id, each with its commit's tree and marked an orphan
 * when no `SnapshotKept` in the log names it (dogfood-8 owner ruling 6).
 */
export class KeptRefsListed extends Schema.TaggedClass<KeptRefsListed>()(
  "KeptRefsListed",
  {
    sessions: Schema.Array(SessionKeptRefs),
  },
) {}

/**
 * The refs status could list, as {@link KeptRefsListed} shows them, from
 * a listing that may miss a ref; `reason` says why (review 3 F3). In a
 * repository whose ref storage is not files, such as `reftable`, git
 * lists no ref that resolves to no object, so a dangling symbolic ref
 * under `refs/tarlatan/` may be missing here and may remain after a
 * finished close. Status still answers.
 */
export class KeptRefsIncomplete extends Schema.TaggedClass<KeptRefsIncomplete>()(
  "KeptRefsIncomplete",
  {
    sessions: Schema.Array(SessionKeptRefs),
    reason: Schema.String,
  },
) {}

/**
 * The ref listing did not run, or git failed: no worktree is recorded,
 * git's HOME is refused, or git could not list; `reason` says why. Status
 * still answers.
 */
export class KeptRefsSkipped extends Schema.TaggedClass<KeptRefsSkipped>()(
  "KeptRefsSkipped",
  {
    reason: Schema.String,
  },
) {}

/**
 * The kept refs as status read them; see {@link KeptRefsListed},
 * {@link KeptRefsIncomplete} and {@link KeptRefsSkipped}.
 */
export const KeptRefsStatus = Schema.Union([
  KeptRefsListed,
  KeptRefsIncomplete,
  KeptRefsSkipped,
])
/** The kept refs as status read them. */
export type KeptRefsStatus = typeof KeptRefsStatus.Type

/** The startup worktree check: whether it passed, and the HEAD or the reason. */
export const WorktreeStatus = Schema.Struct({
  passed: Schema.Boolean,
  detail: Schema.String,
})

/** Everything `status` shows. */
export const StatusReport = Schema.Struct({
  state: SessionState,
  /** Whether a ledger file was found; without one the ledger reads as no rows. */
  ledgerFound: Schema.Boolean,
  incomplete: Schema.Array(IncompleteAttempt),
  launches: Schema.Array(LaunchEvidence),
  holds: Schema.Array(Hold),
  armedWaivers: ArmedWaivers,
  pinsMatch: Schema.Record(Client, Schema.Boolean),
  worktree: WorktreeStatus,
  /**
   * The finding that the worktree's HEAD moved from the open session's
   * base, which refuses the launches and `close --finished` (owner ruling
   * of 2026-11-23); none on the base, with no session open, or when the
   * worktree check read no HEAD.
   */
  headMoved: Schema.Option(HeadMoved),
  /**
   * The open session's correction limit, `maxCorrections` plus its grants
   * of rounds (v0.2.0 design, "The correction limit"); none with no
   * session open. The grants themselves are in the state's `roundsGranted`.
   */
  correctionLimit: Schema.Option(Schema.Int),
  /**
   * The open session's line (dogfood-8b): the position, each attempt's
   * parent and whether it is on the current line, superseded, withdrawn
   * or unfinished, and the corrections counted beside the limit; none with
   * no session open.
   */
  line: Schema.Option(LineReport),
  /**
   * The retry or back-up the open session is held by, with its last
   * result's paths and messages, or reason, if it has one (dogfood-8b);
   * none when nothing holds it or no session is open.
   */
  heldRestore: Schema.Option(HeldRestore),
  /**
   * The open session's last attempt when Claude's usage limit cut it off
   * and the line still stands on it (dogfood-13 owner ruling 4): its
   * operation, role, rejected windows and the `back-up` command that goes
   * on; none after any other outcome, a later attempt, a back-up or a
   * retry, or with no session open.
   */
  rateLimited: Schema.Option(RateLimitedReport),
  /**
   * The findings of the awaited review, the review whose correction the
   * state awaits, else the last review on the current line, each with its
   * qualified id `<reviewOpId>:<findingId>` (which `overrule` takes), its
   * severity and whether it is overruled (dogfood-14 owner ruling 7); empty
   * with no session open, no review on the line, or none recorded.
   */
  awaitedFindings: Schema.Array(AwaitedFinding),
  /** Every kept ref by session, orphans marked, or why the listing was skipped (dogfood-8). */
  keptRefs: KeptRefsStatus,
  /**
   * Every attempt of the open session with no kept end tree, in log
   * order: one whose end snapshot or its ref failed, one interrupted
   * before batch F, one the owner attested ended, or one still running;
   * empty with no session open.
   */
  noKeptEndTree: Schema.Array(OpId),
  /**
   * The open session's back-up targets, among the state's `backUpTargets`,
   * whose restored tree was not kept, so `back-up` to each is refused with
   * `NoKeptTree` (dogfood-8c owner rulings 4 and 5, owner finding F2): the
   * open with no `KeptAtOpen` of this session, a review with no kept start,
   * an implementation or a correction with no kept end; empty with no
   * session open.
   */
  noKeptBackUpTree: Schema.Array(BackUpTarget),
  reports: Schema.Array(ReportIntegrity),
  briefs: Schema.Array(BriefIntegrity),
  /**
   * The configured Codex pin beside the version the review profile was
   * verified on; `review` is refused when they differ (dogfood-9 owner
   * ruling 1).
   */
  reviewProfile: ReviewProfileStatus,
  /**
   * Each review of the open session with its rollout: recorded (path and
   * digest, the copy checked), missing with the reason, or not recorded
   * (dogfood-9 owner ruling 9); empty with no session open.
   */
  rollouts: Schema.Array(ReviewRolloutStatus),
  /**
   * The open session's own `TaskReviewChecked`, as `session open` recorded
   * it, never recomputed and never another session's (dogfood-18 owner
   * ruling 7); none when the open recorded none or no session is open.
   */
  taskReviewCheck: Schema.Option(TaskReviewChecked),
  evidenceCaveat: Schema.String,
  /** What a snapshot covers, the statement every review brief carries (review item M01). */
  coverage: Schema.String,
})
/** A status report; see {@link StatusReport}. */
export type StatusReport = typeof StatusReport.Type

/**
 * What one `status` read observed: the report, the log's events it was
 * built from, the HEAD the worktree check read, if any, which the report
 * shows only through `headMoved`, the session line folded from those
 * events, and the awaited review the report's `awaitedFindings` came
 * from. `next` judges its verdicts and shows its summary from these
 * (dogfood-14 owner ruling 1), so the line is folded once for both
 * (review 4 F3).
 */
export interface StatusObserved {
  readonly report: StatusReport
  readonly events: ReadonlyArray<ProjectEvent>
  readonly head: Option.Option<Revision>
  readonly line: Option.Option<SessionLine>
  readonly awaitedReview: Option.Option<AwaitedReview>
}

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
    const read = yield* readLog(context.capabilities.log)
    const fold = foldSession(read.events)
    const worktree = yield* Effect.catch(
      headedReading(context, read.events),
      unrunCheck,
    )
    const listing = yield* Effect.result(context.capabilities.readProcesses())
    const ledger = yield* context.capabilities.ledgerRows
    const line = lineOf(read.events)
    const openLine = openSessionLine(fold.state, line)
    const awaited = awaitedReviewIn(fold.state, line)
    const report = {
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
      worktree: Result.match(worktree.verdict, {
        onSuccess: (head) => ({ passed: true, detail: head }),
        onFailure: (reason) => ({ passed: false, detail: reason }),
      }),
      headMoved: movedHead(fold.state, worktree.head),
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
    } satisfies StatusReport
    return {
      report,
      events: read.events,
      head: worktree.head,
      line,
      awaitedReview: awaited,
    } satisfies StatusObserved
  })

/**
 * The awaited review in `state`, the session line being `line`
 * (dogfood-14 owner rulings 4 and 7): the review `awaitedReviewOf` names,
 * with each finding as `awaitedReview` shows it; none with no session open
 * or no review awaited. Status shows its findings as `awaitedFindings` and
 * `next` shows the whole review, both from this one fold of the line
 * (review 4 F3).
 */
const awaitedReviewIn = (
  state: SessionState,
  line: Option.Option<SessionLine>,
): Option.Option<AwaitedReview> =>
  Option.map(
    Option.product(openSessionOf(state), awaitedReviewOf(state, line)),
    ([session, reviewOpId]) => awaitedReview(session, reviewOpId),
  )

/** The `TaskReviewChecked` that `session` recorded at its open, if it recorded one. */
const checkOf = (
  events: ReadonlyArray<ProjectEvent>,
  session: OpenSession,
): Option.Option<TaskReviewChecked> =>
  Arr.findFirst(
    Arr.filter(events, Schema.is(TaskReviewChecked)),
    (check) => check.sessionId === session.opened.sessionId,
  )

/**
 * The open session with its line, folded once from `events` for both the
 * line report and the rate-limited attempt (dogfood-13); none when no
 * session is open or the log holds no line for it.
 */
const openSessionLine = (
  state: SessionState,
  sessionLine: Option.Option<SessionLine>,
): Option.Option<{
  readonly session: OpenSession
  readonly line: SessionLine
}> => {
  const withLine = (session: OpenSession) =>
    Option.map(sessionLine, (line) => ({ session, line }))
  return Option.flatMap(openSessionOf(state), withLine)
}

/**
 * A worktree check that could not run, as status reports it: not passed,
 * with the failure as the detail (review item R01). Status still answers.
 * An attribute source left unread after a HEAD read keeps that HEAD, so a
 * moved HEAD is still a finding (owner finding F3, dogfood-3a round 2).
 */
const unrunCheck = (failure: WorktreeCheckUnrun | UnreadAtHead) =>
  Effect.succeed<WorktreeReading>(
    Schema.is(UnreadAtHead)(failure)
      ? {
          verdict: Result.fail(Formatter.formatJson(failure.unread)),
          head: Option.some(failure.head),
        }
      : {
          verdict: Result.fail(Formatter.formatJson(failure)),
          head: Option.none(),
        },
  )

/**
 * The kept refs listed in the recorded worktree's repository, grouped and
 * marked by Features; shown with the reason when the listing may be
 * incomplete (review 3 F3); skipped with the reason when no worktree is
 * recorded or the listing fails. Never fails, never writes.
 */
const keptRefsOf = (
  context: StatusContext,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Option.match(recordedWorktree(events), {
    onNone: () =>
      Effect.succeed<KeptRefsStatus>(
        new KeptRefsSkipped({ reason: noWorktreeReason }),
      ),
    onSome: (recorded) =>
      Effect.match(context.capabilities.listKeptRefs(recorded), {
        onFailure: (unlisted): KeptRefsStatus =>
          new KeptRefsSkipped({ reason: unlisted.reason }),
        onSuccess: (listing): KeptRefsStatus => {
          const sessions = keptRefsBySession(
            listing.entries,
            keptSnapshotsIn(events),
          )
          return Option.match(listing.incomplete, {
            onNone: () => new KeptRefsListed({ sessions }),
            onSome: (reason) => new KeptRefsIncomplete({ sessions, reason }),
          })
        },
      }),
  })

/** Why the ref listing is skipped with no worktree recorded. */
const noWorktreeReason = "no supervisor worktree is recorded"

/** The open session's recorded reports. */
const reportsOf = (state: SessionState): ReadonlyArray<ReportRecorded> =>
  Option.match(openSessionOf(state), {
    onNone: () => [],
    onSome: (session) => session.reports,
  })

/** One incomplete attempt's operation and grant. */
const incompleteAttempt = (attempt: SessionAttempt): IncompleteAttempt => ({
  opId: attempt.intent.opId,
  grantId: attempt.intent.grantId,
})

/** One attempt with the evidence the listing gives about its launch, if one is recorded. */
const launchEvidence = (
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

/** The open session's attempts. */
const attemptsOf = (state: SessionState): ReadonlyArray<SessionAttempt> =>
  Option.match(openSessionOf(state), {
    onNone: () => [],
    onSome: (session) => session.attempts,
  })

/** Whether an attempt's brief is recorded and present with its recorded hash. */
const briefIntegrityOf = (digests: RecordedDigests, attempt: SessionAttempt) =>
  Effect.map(
    attemptBriefIntact(digests, attempt),
    (briefIntact): BriefIntegrity => ({
      opId: attempt.intent.opId,
      briefIntact,
    }),
  )

/** Whether a report's two files are present with their recorded hashes. */
const integrityOf = (digests: RecordedDigests, report: ReportRecorded) =>
  Effect.all({
    opId: Effect.succeed(report.opId),
    rawIntact: fileIntact(digests, report.rawPath, report.rawSha256),
    handoffIntact: fileIntact(
      digests,
      report.handoffPath,
      report.handoffSha256,
    ),
  })
