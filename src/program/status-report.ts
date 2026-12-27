// The status report's schema and what one status read observed; the report
// stands apart because every renderer and `next` name its fields.
import { PathsDeleted } from "../domain/editing-events.ts"
import { Option, Schema } from "effect"
import { Clients } from "../domain/clients.ts"
import { TaskReviewChecked } from "../domain/events.ts"
import { findingLedgerFields } from "../domain/finding-ledger-report.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { Hold } from "../domain/holds.ts"
import { IncompleteReviewReport } from "../domain/incomplete-review.ts"
import { OpId, type Revision } from "../domain/ids.ts"
import { AwaitedFinding, type AwaitedReview } from "../domain/next.ts"
import { BackUpTarget } from "../domain/session-commands.ts"
import { RateLimitedReport } from "../domain/rate-limited-attempt.ts"
import { HeldRestore, SessionState } from "../domain/session-state.ts"
import { ArmedWaivers, LineReport } from "../domain/session-line.ts"
import { SessionCosts } from "../domain/step-cost-totals.ts"
import { HeadMoved } from "../features/command-refusals.ts"
import type { GroupListing } from "../features/check-status.ts"
import { type SessionLine } from "../features/session-line-model.ts"
import type { StoppedReviewSeen } from "./stopped-review-observed.ts"
import { ReviewProfileStatus, ReviewRolloutStatus } from "./status-review.ts"
import { ChangeStatus } from "./status-changes.ts"
import {
  BriefIntegrity,
  IncompleteAttempt,
  KeptRefsStatus,
  LaunchEvidence,
  ReportIntegrity,
  WorktreeStatus,
} from "./status-entries.ts"

/**
 * Each pinned client's pin check (client-pins.ts): a client with no pin
 * configured has no entry, since no role of the configuration uses it.
 */
export const PinsMatch = Schema.Struct({
  [Clients.Claude]: Schema.optionalKey(Schema.Boolean),
  [Clients.Codex]: Schema.optionalKey(Schema.Boolean),
})
/** The pin checks; see {@link PinsMatch}. */
export type PinsMatch = typeof PinsMatch.Type

/** The report's fields about the session, its ledger, holds and pins. */
const sessionFields = {
  state: SessionState,
  /**
   * Whether a ledger file was found; without one the ledger reads as no rows.
   */
  ledgerFound: Schema.Boolean,
  incomplete: Schema.Array(IncompleteAttempt),
  launches: Schema.Array(LaunchEvidence),
  holds: Schema.Array(Hold),
  armedWaivers: ArmedWaivers,
  pinsMatch: PinsMatch,
}

/** The report's fields about the startup worktree check. */
const worktreeFields = {
  worktree: WorktreeStatus,
  /**
   * The finding that the worktree's HEAD moved from the open session's
   * base, which refuses the launches and `close --finished` (owner ruling
   * of 2026-11-23); none on the base, with no session open, or when the
   * worktree check read no HEAD.
   */
  headMoved: Schema.Option(HeadMoved),
}

/** The report's fields about the open session's line and its limit. */
const lineFields = {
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
}

/** The report's fields about what goes on after the line's last attempt. */
const followFields = {
  /**
   * The open session's last attempt when a client's usage limit cut it off
   * (Claude's with its windows, Codex's with none; dogfood-25 ruling 11)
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
  /**
   * The open session's latest review when its reviewer stopped it
   * (dogfood-32 ruling 4): the line stands on it, recorded `Unclassified`,
   * and its handoff, at its recorded digest, holds the `Review incomplete:`
   * marker before a findings block that decodes. Its operation, the
   * reason's first 300 characters and the recovery; none after a later
   * review or a back-up, with no session open, or when the handoff is
   * missing or changed (status-incomplete-review.ts).
   */
  incompleteReview: Schema.Option(IncompleteReviewReport),
}

/** The report's fields about kept refs and the integrity of recorded files. */
const recordFields = {
  /**
   * Every kept ref by session, orphans marked, or why the listing was skipped
   * (dogfood-8).
   */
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
}

/** The report's field about what the open session's steps cost. */
const costFields = {
  /**
   * The open session's costs (dogfood-20 owner ruling 6): each attempt in
   * log order with its recorded cost or `CostUnrecorded`, and the totals
   * by client; no attempts and zero totals with no session open.
   */
  costs: SessionCosts,
  /**
   * The open session's logged changes in log order, each with whether its
   * published patch is present at its digest (dogfood-22 owner ruling 11);
   * empty with no session open.
   */
  changes: Schema.Array(ChangeStatus),
  /**
   * The open session's `PathsDeleted`, in log order: each editing attempt
   * that deleted paths, with them (Codex editing, D3); empty with no
   * session open.
   */
  deletions: Schema.Array(PathsDeleted),
}

/** The report's fields about the review and the standing statements. */
const reviewFields = {
  /**
   * The configured Codex pin beside the version the review profile was
   * verified on; `review` is refused when they differ (dogfood-9 owner
   * ruling 1).
   */
  reviewProfile: ReviewProfileStatus,
  /** The same for Codex's editing profile (Codex editing, "The pin"). */
  editingProfile: ReviewProfileStatus,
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
  /**
   * What a snapshot covers, the statement every review brief carries (review
   * item M01).
   */
  coverage: Schema.String,
}

/** Everything `status` shows. */
export const StatusReport = Schema.Struct({
  ...sessionFields,
  ...worktreeFields,
  ...lineFields,
  ...followFields,
  ...recordFields,
  ...costFields,
  ...reviewFields,
  ...findingLedgerFields,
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
  /**
   * The UTC listing the checks of `events` were judged by (an empty one
   * when no check lacked an end), which `next` judges `check` with
   * (dogfood-27 ruling 3).
   */
  readonly checkListing: GroupListing
  /** Whether the configuration status read has a `checks` block. */
  readonly checksConfigured: boolean
  readonly head: Option.Option<Revision>
  readonly line: Option.Option<SessionLine>
  readonly awaitedReview: Option.Option<AwaitedReview>
  /**
   * `correct`'s stopped-review fact from status's one read of the awaited
   * unusable review's handoff, or that read's failure (dogfood-34; F2 of
   * review mxgu14uj-is0agc).
   */
  readonly stoppedReview: StoppedReviewSeen
}
