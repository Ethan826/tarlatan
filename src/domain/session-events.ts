// The assisted session's events in the project log (plan "Events"): a
// session's opening and close, each attempt's recorded brief and report, the
// snapshots and handoffs between attempts, the review check, the
// owner's attestation that a step ended, a usable review's findings, and
// the owner's rulings, overrules and granted rounds, the snapshots kept
// by ref, and the requests and results of retry and back-up (v0.2.0).
// Re-exported by events.ts, which holds the union.
import { Effect, Option, Schema } from "effect"
import { GrantId, OpId, Revision, TrancheId } from "./ids.ts"
import { Role } from "./roles.ts"
import {
  Attestation,
  CloseKind,
  RecordedGitIdentity,
  SessionId,
  Sha256,
} from "./session.ts"
import { pathText, epochMillis } from "./session-event-fields.ts"

/**
 * A session opened for tranche `tranche` on the task file `taskPath`
 * (hash `taskSha256`), from `baseRevision`, in the supervisor worktree
 * recorded as `worktree`.
 */
export class SessionOpened extends Schema.TaggedClass<SessionOpened>()(
  "SessionOpened",
  {
    sessionId: SessionId,
    tranche: TrancheId,
    taskPath: pathText,
    taskSha256: Sha256,
    baseRevision: Revision,
    worktree: RecordedGitIdentity,
  },
) {}

/**
 * Attempt `opId`'s report files, published before this record: the raw
 * output and the handoff (an empty file when the client gave none), each
 * with its SHA-256. Appended in one batch with the attempt's `Finished`.
 */
export class ReportRecorded extends Schema.TaggedClass<ReportRecorded>()(
  "ReportRecorded",
  {
    sessionId: SessionId,
    opId: OpId,
    role: Role,
    rawPath: pathText,
    rawSha256: Sha256,
    handoffPath: pathText,
    handoffSha256: Sha256,
  },
) {}

/**
 * A back-up's target, defined beside the `back-up` command (dogfood-8c owner
 * ruling 2); see session-commands.ts.
 */
export {
  BackUpTarget,
  BackUpToAttempt,
  BackUpToOpen,
} from "./session-commands.ts"

/**
 * The owner approved handing attempt `fromOpId`'s result on to `toRole`
 * at tree `tree`, attesting `attests`. `findingsSha256` is the hash of the
 * findings file a correction receives; other handoffs have none.
 */
export class HandoffApproved extends Schema.TaggedClass<HandoffApproved>()(
  "HandoffApproved",
  {
    sessionId: SessionId,
    fromOpId: OpId,
    toRole: Role,
    tree: Revision,
    findingsSha256: Schema.OptionFromOptionalKey(Sha256),
    attests: Attestation,
  },
) {}

/**
 * The owner refused to hand attempt `fromOpId`'s result on; `note` says why.
 */
export class HandoffRejected extends Schema.TaggedClass<HandoffRejected>()(
  "HandoffRejected",
  { sessionId: SessionId, fromOpId: OpId, note: Schema.String },
) {}

/**
 * The tree review `reviewOpId` was given, `reviewedTree`, compared with a
 * fresh snapshot, `currentTree`, at the next handoff. Equality shows only
 * that the covered contents match at both ends; then the event has no
 * `changes` and encodes as it always has. Since dogfood-25 (owner ruling
 * 2) a snapshot in the accepted set but unlike the reviewed tree is
 * recorded too, with `changes`: every change logged after that review's
 * `Intended`, on any line, in log order, which is what was logged since
 * the review, not a path through the accepted set. Absent by default when
 * one is constructed. With it the event needs format 5, the one event of
 * an earlier format whose format a field raises.
 */
export class ReviewChecked extends Schema.TaggedClass<ReviewChecked>()(
  "ReviewChecked",
  {
    sessionId: SessionId,
    reviewOpId: OpId,
    reviewedTree: Revision,
    currentTree: Revision,
    changes: Schema.OptionFromOptionalKey(Schema.Array(OpId)).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
  },
) {}

/**
 * The owner attests that attempt `opId`, reserved by grant `grantId`, has
 * ended, at `endedAt` (epoch milliseconds; the plan's `at`, named like
 * `Finished.endedAt` because the house lint reserves `.at` for arrays).
 * Its grant is then charged at its estimate; no `Finished` and no
 * outcome is written for it.
 */
export class StepEndedByOwner extends Schema.TaggedClass<StepEndedByOwner>()(
  "StepEndedByOwner",
  { opId: OpId, grantId: GrantId, endedAt: epochMillis },
) {}

/**
 * The session closed, `how`, with the owner's `note`. `attests` is the
 * attestation a `finished` close requires; the command rules refuse a
 * `finished` close without it.
 */
export class SessionClosed extends Schema.TaggedClass<SessionClosed>()(
  "SessionClosed",
  {
    sessionId: SessionId,
    how: CloseKind,
    note: Schema.String,
    attests: Schema.OptionFromOptionalKey(Attestation),
  },
) {}
