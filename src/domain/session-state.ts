// The states of an assisted session (plan "Commands and their
// prerequisites", "Outcomes and usable attempts"): what the project log
// says about the current session, as Features folds it. Each open state
// carries the session's facts; the command rules read the state's tag.
import { Schema } from "effect"
import { OpId, Revision } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { Role } from "./roles.ts"
import { GrantedRounds, OverruledFinding, Ruling } from "./rulings.ts"
import { BackUpTarget } from "./session-commands.ts"
import { CloseKind, SessionId } from "./session.ts"
import {
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
} from "./retry-events.ts"
import { BriefRecorded, FindingsRecorded } from "./session-review-events.ts"
import {
  ReportRecorded,
  SessionOpened,
  StepEndedByOwner,
} from "./session-events.ts"
import { Finished, Intended, Launched } from "./step-events.ts"
import { ClientChosen, ReviewScoped } from "./client-events.ts"
import { ClientPolicy } from "./client-policy.ts"
import { NextReview } from "./next-review.ts"
import { PolicySourceMap } from "./policy-sources.ts"
import { ChangeTrees, PostReviewChange } from "./change-events.ts"
import { SessionChecks } from "./check-status.ts"
import { ArmedWaivers } from "./session-line.ts"

/**
 * One attempt of the session: its `Intended`, and the brief, `Launched`,
 * `Finished` and owner attestation recorded for it so far. An attempt
 * with no `Finished` is incomplete. For a review, `scope` is its
 * `ReviewScoped` (none for a review recorded before dogfood-23, which was
 * whole, and for the other roles), and `chosen` is the `ClientChosen` of a
 * launch that departed from the schedule, which `status` prints with its
 * reason (dogfood-23 owner rulings 2 and 19).
 */
export const SessionAttempt = Schema.Struct({
  intent: Intended,
  brief: Schema.Option(BriefRecorded),
  launched: Schema.Option(Launched),
  finished: Schema.Option(Finished),
  endedByOwner: Schema.Option(StepEndedByOwner),
  scope: Schema.Option(ReviewScoped),
  chosen: Schema.Option(ClientChosen),
})
/** One attempt; see {@link SessionAttempt}. */
export type SessionAttempt = typeof SessionAttempt.Type

/**
 * A request to restore the worktree: a retry's or a back-up's (v0.2.0 design,
 * "Retry and back-up").
 */
export const RestoreRequest = Schema.Union([RetryRequested, BackUpRequested])
/** A restore request; see {@link RestoreRequest}. */
export type RestoreRequest = typeof RestoreRequest.Type

/**
 * A restore's result that keeps the session held: incomplete or unverified, of
 * either command.
 */
export const HeldResult = Schema.Union([
  RetryIncomplete,
  RetryUnverified,
  BackUpIncomplete,
  BackUpUnverified,
])
/** A result that keeps the session held; see {@link HeldResult}. */
export type HeldResult = typeof HeldResult.Type

/**
 * A restore request with no result yet, or whose last result is
 * incomplete or unverified (v0.2.0 design, "Back-up", the hold;
 * dogfood-8b owner ruling 5): `request` and its `last` result, if any.
 * While one is held, every command but `status`, the same command again
 * and one close is refused with `RestoreHeld`; the state's tag stays what
 * it was.
 */
export const HeldRestore = Schema.Struct({
  request: RestoreRequest,
  last: Schema.Option(HeldResult),
})
/** A held restore; see {@link HeldRestore}. */
export type HeldRestore = typeof HeldRestore.Type

/** A review and the tree it was handed. */
export const ReviewedPoint = Schema.Struct({ opId: OpId, tree: Revision })
/** A review and its tree; see {@link ReviewedPoint}. */
export type ReviewedPoint = typeof ReviewedPoint.Type

/**
 * The facts of an open session: how it was opened, its attempts in log
 * order, its recorded reports, the corrections counted toward the limit
 * (the session's line decides them, session-line.ts: the corrections on
 * the current line, every unfinished one not withdrawn, and those a
 * back-up with `keepCount` superseded; plan decision P9 sets the default
 * limit at two, which the owner's `rounds grant` raises), the tree of the
 * nearest review at or before the line's position, or of the incomplete
 * review launched from it (dogfood-8b owner ruling 3), the restore the
 * session is held by, if any (`heldRestore`, dogfood-8b), and (v0.2.0)
 * the owner's rulings in session order with their supersede marks, each
 * usable review's recorded findings, the overruled findings, each
 * named by its review and its finding id together, and the session's
 * grants of correction rounds in log order (`RoundsGranted`; the limit
 * they raise is computed from them, not stored). `backUpTargets` are the
 * line's back-up targets (dogfood-8c owner ruling 4): the open, then every
 * usable finished attempt on the current line, oldest first, listed
 * whether or not its tree was kept (status's `noKeptBackUpTree` names that
 * gap). `currentTree` is the session's current tree (shared session record
 * design, section 1; dogfood-22 owner ruling 4): the tree a hand edit is
 * judged against, some only in `OpenNoAttempt` and in a usable
 * `AwaitingHandoff`, and only when that tree was kept. `lastReview` is the
 * last usable review on the current line with the tree it was handed, the
 * base of a `since-last` review; `standingGate` is the latest gate review
 * that stands on the current line (client selection design, "The policy";
 * dogfood-23 owner rulings 2 and 22), judged with the session's own policy.
 * `policy` is the session's `PolicyRecorded` policy, else, for a session
 * opened before dogfood-24, Claude editing and the legacy review map;
 * `policySources` is that event's sources, none (absent in the encoded
 * state) without one; `nextReview` is what the schedule owes next
 * (dogfood-24 owner rulings 5, 6 and 14). `postReviewChanges` are the
 * session's changes logged after the `Intended` of the review
 * `reviewedTree` comes from, on any line, in log order, or every change
 * since the open when there is no such review (dogfood-25 owner rulings 1
 * and 7); `postReviewTrees` are the same changes' trees, in the same
 * order, from which the rules compute the accepted set (coordinator
 * ruling R1). `checks` is the session's checks as `status` shows them
 * (dogfood-26 ruling 8): the fold leaves it out, since whether a check is
 * still running needs a process listing, and `status` adds it. All are
 * plain arrays and structs, since `status` prints the state encoded.
 */
export const OpenSession = Schema.Struct({
  opened: SessionOpened,
  attempts: Schema.Array(SessionAttempt),
  reports: Schema.Array(ReportRecorded),
  corrections: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  reviewedTree: Schema.Option(Revision),
  currentTree: Schema.Option(Revision),
  rulings: Schema.Array(Ruling),
  findings: Schema.Array(FindingsRecorded),
  overrules: Schema.Array(OverruledFinding),
  roundsGranted: Schema.Array(GrantedRounds),
  heldRestore: Schema.Option(HeldRestore),
  backUpTargets: Schema.Array(BackUpTarget),
  lastReview: Schema.Option(ReviewedPoint),
  standingGate: Schema.Option(OpId),
  policy: ClientPolicy,
  policySources: Schema.OptionFromOptionalKey(PolicySourceMap),
  nextReview: NextReview,
  postReviewChanges: Schema.Array(PostReviewChange),
  postReviewTrees: Schema.Array(ChangeTrees),
  checks: Schema.optionalKey(SessionChecks),
})
/** An open session's facts; see {@link OpenSession}. */
export type OpenSession = typeof OpenSession.Type

/** No session was ever opened in this project. */
export class NoSession extends Schema.TaggedClass<NoSession>()(
  "NoSession",
  {},
) {}

/** The latest session, `sessionId`, closed `how`; none is open. */
export class SessionEnded extends Schema.TaggedClass<SessionEnded>()(
  "SessionEnded",
  { sessionId: SessionId, how: CloseKind },
) {}

/** A session is open and has no attempt yet. */
export class OpenNoAttempt extends Schema.TaggedClass<OpenNoAttempt>()(
  "OpenNoAttempt",
  { session: OpenSession },
) {}

/**
 * At least one attempt is incomplete (`Intended`, no `Finished`) and at
 * least one of those has no owner attestation. It may still run; nothing
 * but `status`, `step-ended` and, after it, `close --interrupted` goes on.
 */
export class AttemptIncomplete extends Schema.TaggedClass<AttemptIncomplete>()(
  "AttemptIncomplete",
  { session: OpenSession, incomplete: Schema.Array(SessionAttempt) },
) {}

/**
 * Every incomplete attempt has the owner's `StepEndedByOwner` (plan
 * decision P6): the session may only close `interrupted`.
 */
export class Interrupted extends Schema.TaggedClass<Interrupted>()(
  "Interrupted",
  { session: OpenSession, incomplete: Schema.Array(SessionAttempt) },
) {}

/**
 * The last attempt, `opId` in role `role`, finished with `outcome` and
 * waits for the owner's handoff command. `usable` says whether the
 * outcome lets the session go on (plan "Outcomes and usable attempts");
 * an unusable one allows only `ruling add`, `rounds grant`, `back-up` to
 * an earlier target and `close --abandoned` (decision P11; `ruling add`
 * is allowed in every `AwaitingHandoff`, v0.2.0, dogfood-6b, `rounds
 * grant` likewise, dogfood-7, and `back-up` likewise, dogfood-8c).
 */
export class AwaitingHandoff extends Schema.TaggedClass<AwaitingHandoff>()(
  "AwaitingHandoff",
  {
    session: OpenSession,
    opId: OpId,
    role: Role,
    outcome: StepOutcome,
    usable: Schema.Boolean,
  },
) {}

/**
 * The owner rejected attempt `fromOpId`'s handoff; only `ruling add`,
 * `rounds grant`, `back-up` and `close --abandoned` remain. A completed
 * back-up clears the rejection, whether it returns to the rejected
 * attempt or to an earlier one (dogfood-8c).
 */
export class Rejected extends Schema.TaggedClass<Rejected>()("Rejected", {
  session: OpenSession,
  fromOpId: OpId,
}) {}

/** Any session state; see the members. */
export const SessionState = Schema.Union([
  NoSession,
  SessionEnded,
  OpenNoAttempt,
  AttemptIncomplete,
  Interrupted,
  AwaitingHandoff,
  Rejected,
])
/** A session state; see {@link SessionState}. */
export type SessionState = typeof SessionState.Type

/** The session fold's result: the state and the armed waivers. */
export const SessionFold = Schema.Struct({
  state: SessionState,
  armedWaivers: ArmedWaivers,
})
/** The session fold's result; see {@link SessionFold}. */
export type SessionFold = typeof SessionFold.Type
