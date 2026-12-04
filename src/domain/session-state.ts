// The states of an assisted session (plan "Commands and their
// prerequisites", "Outcomes and usable attempts"): what the project log
// says about the current session, as Features folds it. Each open state
// carries the session's facts; the command rules read the state's tag.
import { Schema } from "effect"
import { Client } from "./clients.ts"
import { OpId, Revision, WaiverId } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { Role } from "./roles.ts"
import { GrantedRounds, OverruledFinding, Ruling } from "./rulings.ts"
import { BackUpTarget, CloseKind, SessionId } from "./session.ts"
import {
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  BriefRecorded,
  FindingsRecorded,
  ReportRecorded,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  SessionOpened,
  StepEndedByOwner,
} from "./session-events.ts"
import { Finished, Intended, Launched } from "./step-events.ts"

/**
 * One attempt of the session: its `Intended`, and the brief, `Launched`,
 * `Finished` and owner attestation recorded for it so far. An attempt
 * with no `Finished` is incomplete.
 */
export const SessionAttempt = Schema.Struct({
  intent: Intended,
  brief: Schema.Option(BriefRecorded),
  launched: Schema.Option(Launched),
  finished: Schema.Option(Finished),
  endedByOwner: Schema.Option(StepEndedByOwner),
})
/** One attempt; see {@link SessionAttempt}. */
export type SessionAttempt = typeof SessionAttempt.Type

/** A request to restore the worktree: a retry's or a back-up's (v0.2.0 design, "Retry and back-up"). */
export const RestoreRequest = Schema.Union([RetryRequested, BackUpRequested])
/** A restore request; see {@link RestoreRequest}. */
export type RestoreRequest = typeof RestoreRequest.Type

/** A restore's result that keeps the session held: incomplete or unverified, of either command. */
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
 * gap). All are plain arrays and structs, since `status` prints the state
 * encoded.
 */
export const OpenSession = Schema.Struct({
  opened: SessionOpened,
  attempts: Schema.Array(SessionAttempt),
  reports: Schema.Array(ReportRecorded),
  corrections: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  reviewedTree: Schema.Option(Revision),
  rulings: Schema.Array(Ruling),
  findings: Schema.Array(FindingsRecorded),
  overrules: Schema.Array(OverruledFinding),
  roundsGranted: Schema.Array(GrantedRounds),
  heldRestore: Schema.Option(HeldRestore),
  backUpTargets: Schema.Array(BackUpTarget),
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

/** The waiver armed for each provider, if any (design "Waivers"). */
export const ArmedWaivers = Schema.Record(Client, Schema.Option(WaiverId))
/** The attempt is on the session's current line (v0.2.0 design, "The session's line"). */
export class OnCurrentLine extends Schema.TaggedClass<OnCurrentLine>()(
  "OnCurrentLine",
  {},
) {}

/** The attempt finished and is off the current line: a back-up superseded it. */
export class Superseded extends Schema.TaggedClass<Superseded>()(
  "Superseded",
  {},
) {}

/** `StepRetried` withdrew the attempt; it is on no line. */
export class Withdrawn extends Schema.TaggedClass<Withdrawn>()(
  "Withdrawn",
  {},
) {}

/** The attempt has not finished and is not withdrawn: it runs, or the owner ended it. */
export class Unfinished extends Schema.TaggedClass<Unfinished>()(
  "Unfinished",
  {},
) {}

/** Where an attempt stands on the session's line; see the members. */
export const LineStanding = Schema.Union([
  OnCurrentLine,
  Superseded,
  Withdrawn,
  Unfinished,
])
/** Where an attempt stands; see {@link LineStanding}. */
export type LineStanding = typeof LineStanding.Type

/**
 * One attempt as status shows the line (dogfood-8b, "Status"): its
 * operation, its parent (none for the open) and where it stands.
 */
export const LineEntry = Schema.Struct({
  opId: OpId,
  parent: Schema.Option(OpId),
  standing: LineStanding,
})
/** One attempt on the line; see {@link LineEntry}. */
export type LineEntry = typeof LineEntry.Type

/**
 * The open session's line as status shows it (dogfood-8b, "Status"): the
 * position (none for the open), every attempt in log order with its
 * parent and standing, and the corrections counted beside the limit.
 */
export const LineReport = Schema.Struct({
  position: Schema.Option(OpId),
  attempts: Schema.Array(LineEntry),
  corrections: Schema.Int,
  limit: Schema.Int,
})
/** The line as status shows it; see {@link LineReport}. */
export type LineReport = typeof LineReport.Type

/** The armed waivers; see {@link ArmedWaivers}. */
export type ArmedWaivers = typeof ArmedWaivers.Type

/** The session fold's result: the state and the armed waivers. */
export const SessionFold = Schema.Struct({
  state: SessionState,
  armedWaivers: ArmedWaivers,
})
/** The session fold's result; see {@link SessionFold}. */
export type SessionFold = typeof SessionFold.Type
