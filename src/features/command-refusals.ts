// Why a session command is refused (plan "Commands and their
// prerequisites"): one tagged reason per prerequisite that failed. The
// command rules in command-rules.ts return every reason that applies, so
// the owner sees all of them at once.
import { Array as Arr, Option, Schema } from "effect"
import { Client } from "../domain/clients.ts"
import { Hold } from "../domain/holds.ts"
import { GrantId, OpId, Revision, RulingId } from "../domain/ids.ts"
import { BackUpTarget, type StepEnded } from "../domain/session.ts"
import {
  RestoreRequest,
  type SessionAttempt,
  SessionState,
} from "../domain/session-state.ts"
import { openSessionOf } from "./session-phases.ts"

/** The command needs the project's lock, and the caller does not hold it. */
export class LockNotHeld extends Schema.TaggedClass<LockNotHeld>()(
  "LockNotHeld",
  {},
) {}

/** The session is in `state`, which this command does not accept. */
export class WrongState extends Schema.TaggedClass<WrongState>()("WrongState", {
  state: SessionState,
}) {}

/** The startup worktree check (B11a to B11d) did not pass. */
export class WorktreeCheckFailed extends Schema.TaggedClass<WorktreeCheckFailed>()(
  "WorktreeCheckFailed",
  {},
) {}

/** The installed version of `provider`, the client to launch, is not the pinned one. */
export class PinMismatch extends Schema.TaggedClass<PinMismatch>()(
  "PinMismatch",
  { provider: Client },
) {}

/** `hold` blocks the command: any hold but a quota hold blocks every launch. */
export class HeldBy extends Schema.TaggedClass<HeldBy>()("HeldBy", {
  hold: Hold,
}) {}

/** A recorded report file is missing or its hash no longer matches. */
export class ReportsNotIntact extends Schema.TaggedClass<ReportsNotIntact>()(
  "ReportsNotIntact",
  {},
) {}

/** The command needs the owner's `--attest` (decision P12), and it was not given. */
export class NotAttested extends Schema.TaggedClass<NotAttested>()(
  "NotAttested",
  {},
) {}

/** No snapshot was taken, or the one taken failed the raw checks. */
export class SnapshotRefused extends Schema.TaggedClass<SnapshotRefused>()(
  "SnapshotRefused",
  {},
) {}

/**
 * The snapshot `current` differs from the tree the review was given,
 * `reviewed` (none when no review was handed a tree). The review is stale.
 */
export class TreeChanged extends Schema.TaggedClass<TreeChanged>()(
  "TreeChanged",
  { reviewed: Schema.Option(Revision), current: Revision },
) {}

/**
 * The session already launched `corrections` corrections and reached its
 * correction limit, `limit`: `maxCorrections` (decision P9) plus every
 * round the owner granted. `rounds grant` lifts the limit (v0.2.0 design,
 * "The correction limit").
 */
export class CorrectionsExhausted extends Schema.TaggedClass<CorrectionsExhausted>()(
  "CorrectionsExhausted",
  { corrections: Schema.Int, limit: Schema.Int },
) {}

/**
 * `session close --unconverged` while the session's `corrections` are
 * still below its correction `limit`: a correction may still run, so the
 * session has not failed to converge (v0.2.0 design, "The correction
 * limit").
 */
export class CorrectionsRemain extends Schema.TaggedClass<CorrectionsRemain>()(
  "CorrectionsRemain",
  { corrections: Schema.Int, limit: Schema.Int },
) {}

/**
 * `rounds grant` of `count` rounds while the session's grants already
 * add `granted` rounds: `maxCorrections` plus `granted` plus `count`
 * would pass `Number.MAX_SAFE_INTEGER`, so the correction limit would no
 * longer be exact (coordinator's ruling on dogfood-7, finding F2). The
 * bound is technical only; it sets no product cap on rounds.
 */
export class RoundsLimitUnsafe extends Schema.TaggedClass<RoundsLimitUnsafe>()(
  "RoundsLimitUnsafe",
  { granted: Schema.Int, count: Schema.Int },
) {}

/** Attempt `opId` is not an incomplete attempt of the open session. */
export class NotIncomplete extends Schema.TaggedClass<NotIncomplete>()(
  "NotIncomplete",
  { opId: OpId },
) {}

/** Grant `grantId` is not the grant of attempt `opId`. */
export class WrongGrant extends Schema.TaggedClass<WrongGrant>()("WrongGrant", {
  opId: OpId,
  grantId: GrantId,
}) {}

/** The owner already attested that attempt `opId` ended. */
export class AlreadyAttested extends Schema.TaggedClass<AlreadyAttested>()(
  "AlreadyAttested",
  { opId: OpId },
) {}

/**
 * The supervisor worktree's HEAD, `head`, is not the open session's base
 * revision, `base`: something committed or moved the branch since the
 * session opened (owner ruling of 2026-11-23, dogfood-3a). The launches
 * and `session close --finished` refuse it; the owner's exits do not.
 */
export class HeadMoved extends Schema.TaggedClass<HeadMoved>()("HeadMoved", {
  base: Revision,
  head: Revision,
}) {}

/** `ruling add --supersedes` names ruling `rulingId`, which this session has not recorded. */
export class RulingUnknown extends Schema.TaggedClass<RulingUnknown>()(
  "RulingUnknown",
  { rulingId: RulingId },
) {}

/** `ruling add --supersedes` names ruling `rulingId`, which a later ruling already superseded. */
export class RulingSuperseded extends Schema.TaggedClass<RulingSuperseded>()(
  "RulingSuperseded",
  { rulingId: RulingId },
) {}

/**
 * The review awaiting its handoff recorded no finding `findingId`: no
 * such id, or no `FindingsRecorded` at all (a review run before
 * dogfood-6).
 */
export class FindingNotRecorded extends Schema.TaggedClass<FindingNotRecorded>()(
  "FindingNotRecorded",
  { findingId: Schema.String },
) {}

/**
 * `overrule <reviewOpId>:<findingId>` names review `reviewOpId`, which is
 * not `awaitedOpId`, the review whose correction the session awaits
 * (dogfood-14 owner ruling 6). Finding ids restart in each review, so a
 * finding of an earlier review is never overruled in the awaited one's
 * name.
 */
export class ReviewNotAwaited extends Schema.TaggedClass<ReviewNotAwaited>()(
  "ReviewNotAwaited",
  {
    reviewOpId: OpId,
    awaitedOpId: OpId,
  },
) {}

/** Finding `findingId` of the review awaiting its handoff is already overruled. */
export class FindingOverruledAlready extends Schema.TaggedClass<FindingOverruledAlready>()(
  "FindingOverruledAlready",
  { findingId: Schema.String },
) {}

/**
 * The session is held by `request`, a retry or a back-up with no result
 * or whose last result is incomplete or unverified (v0.2.0 design,
 * "Back-up"; dogfood-8b owner ruling 5). Only `status`, the same command
 * again and one close run: `--interrupted` while a retry is held,
 * `--abandoned` while a back-up is.
 */
export class RestoreHeld extends Schema.TaggedClass<RestoreHeld>()(
  "RestoreHeld",
  {
    request: RestoreRequest,
  },
) {}

/**
 * `retry` of attempt `opId`, whose start tree the log does not record as
 * kept (`SnapshotKept(KeptAtStart)`): a session opened under v0.1.x, or an
 * attempt launched before dogfood-8 (dogfood-8b owner ruling 7).
 */
export class NoKeptStart extends Schema.TaggedClass<NoKeptStart>()(
  "NoKeptStart",
  { opId: OpId },
) {}

/**
 * `back-up` to `target`, which is not one of the open session's back-up
 * targets (dogfood-8c owner ruling 6; second review, finding 2): a
 * superseded, withdrawn, unusable or unfinished attempt, or an opId the
 * session did not launch. Only the open and the usable finished attempts
 * on the current line are targets.
 */
export class NotABackUpTarget extends Schema.TaggedClass<NotABackUpTarget>()(
  "NotABackUpTarget",
  {
    target: BackUpTarget,
  },
) {}

/**
 * `back-up` to `target`, whose tree the log does not record as kept
 * (dogfood-8c owner ruling 6): a session opened under v0.1.x, with no
 * `SnapshotKept(KeptAtOpen)`; an attempt launched before dogfood-8; or an
 * end snapshot that was not kept.
 */
export class NoKeptTree extends Schema.TaggedClass<NoKeptTree>()("NoKeptTree", {
  target: BackUpTarget,
}) {}

/** Schema for any reason a command is refused. */
export const Refusal = Schema.Union([
  LockNotHeld,
  WrongState,
  WorktreeCheckFailed,
  PinMismatch,
  HeldBy,
  ReportsNotIntact,
  NotAttested,
  SnapshotRefused,
  TreeChanged,
  CorrectionsExhausted,
  CorrectionsRemain,
  RoundsLimitUnsafe,
  NotIncomplete,
  WrongGrant,
  AlreadyAttested,
  HeadMoved,
  RulingUnknown,
  RulingSuperseded,
  FindingNotRecorded,
  FindingOverruledAlready,
  ReviewNotAwaited,
  RestoreHeld,
  NoKeptStart,
  NotABackUpTarget,
  NoKeptTree,
])
/** Any reason a command is refused; see {@link Refusal}. */
export type Refusal = typeof Refusal.Type

/**
 * The moved HEAD `head` shows while a session is open in `state`: some
 * when a HEAD was read and differs from the open session's base. None
 * when no session is open or no HEAD was read, which is how a command
 * that reads no HEAD, or whose worktree check judged the worktree
 * unready, passes this rule (owner ruling of 2026-11-23, dogfood-3a).
 */
export const movedHead = (
  state: SessionState,
  head: Option.Option<Revision>,
): Option.Option<HeadMoved> =>
  Option.flatMap(openSessionOf(state), (session) =>
    Option.map(
      Option.filter(head, (read) => read !== session.opened.baseRevision),
      (read) =>
        new HeadMoved({ base: session.opened.baseRevision, head: read }),
    ),
  )

/**
 * Why `step-ended` may not record `ended` in `state`: the owner may
 * attest the end of an attempt of the open session that has no
 * `Finished`, with that attempt's grant, once (plan "Settlement for
 * owner-ended steps"). None when it may.
 */
export const stepEndedRefusals = (
  ended: StepEnded,
  state: SessionState,
): ReadonlyArray<Refusal> =>
  Option.match(openSessionOf(state), {
    onNone: () => [new WrongState({ state })],
    onSome: (session) =>
      Option.match(
        Arr.findFirst(
          session.attempts,
          (attempt) => attempt.intent.opId === ended.opId,
        ),
        {
          onNone: () => [new NotIncomplete({ opId: ended.opId })],
          onSome: attemptRefusals(ended),
        },
      ),
  })

/**
 * Why the owner may not attest the end of `attempt` now: it finished,
 * the grant is not its own, or its end is already attested.
 */
const attemptRefusals =
  (ended: StepEnded) =>
  (attempt: SessionAttempt): ReadonlyArray<Refusal> =>
    Option.isSome(attempt.finished)
      ? [new NotIncomplete({ opId: ended.opId })]
      : attempt.intent.grantId !== ended.grantId
        ? [new WrongGrant({ opId: ended.opId, grantId: ended.grantId })]
        : Option.isSome(attempt.endedByOwner)
          ? [new AlreadyAttested({ opId: ended.opId })]
          : []
