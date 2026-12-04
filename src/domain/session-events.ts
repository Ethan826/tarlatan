// The assisted session's events in the project log (plan "Events"): a
// session's opening and close, each attempt's recorded brief and report, the
// snapshots and handoffs between attempts, the review check, the
// owner's attestation that a step ended, a usable review's findings, and
// the owner's rulings, overrules and granted rounds, the snapshots kept
// by ref, and the requests and results of retry and back-up (v0.2.0).
// Re-exported by events.ts, which holds the union.
import { Effect, Option, Schema } from "effect"
import { Findings } from "./findings.ts"
import {
  GrantId,
  OpId,
  Revision,
  RulingId,
  TaskRulingId,
  ThreadId,
  TrancheId,
} from "./ids.ts"
import { KeptPoint, KeptRef } from "./kept-snapshots.ts"
import { Role } from "./roles.ts"
import {
  Attestation,
  BackUpTarget,
  CloseKind,
  GrantNote,
  RecordedGitIdentity,
  RoundCount,
  SessionId,
  Sha256,
} from "./session.ts"

const pathText = Schema.String.check(Schema.isNonEmpty())
const epochMillis = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const nonEmptyText = Schema.String.check(Schema.isNonEmpty())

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
 * The findings of review `reviewOpId` in session `sessionId`, in the
 * reviewer's order, as decoded from its findings block (v0.2.0 design,
 * "Commands and events"). Appended in batch F after the review's
 * `Finished` and `ReportRecorded`, only when the review's outcome is
 * usable (`Success`, with an empty list, or `ChangesRequested`); a review
 * whose block repeats an id is `Unclassified` and records none. The log,
 * not the findings file, is what later command rules read. v0.1.1 does
 * not decode it, so it raises a log at format 1 to 2.
 */
export class FindingsRecorded extends Schema.TaggedClass<FindingsRecorded>()(
  "FindingsRecorded",
  { sessionId: SessionId, reviewOpId: OpId, findings: Findings },
) {}

/**
 * The task ruling a session's ruling was copied from at `session open`
 * (dogfood-18 owner rulings 4 and 14): the task path with the spelling the
 * task ruling was recorded with, the task ruling's id, and the digest the
 * task file had when the task ruling was made.
 */
export const FromTaskRuling = Schema.Struct({
  taskPath: pathText,
  rulingId: TaskRulingId,
  taskSha256: Sha256,
})
/** A copied ruling's source; see {@link FromTaskRuling}. */
export type FromTaskRuling = typeof FromTaskRuling.Type

/**
 * The owner's ruling `rulingId` in session `sessionId` (v0.2.0 design,
 * "Commands and events"): its `text`, non-empty and kept as given, line
 * breaks included, and the earlier ruling it `supersedes`, if any. Every
 * later brief of the session lists it. Appended by `ruling add`, and by
 * `overrule` beside its `FindingOverruled`. v0.1.1 does not decode it,
 * so it raises a log at format 1 to 2.
 *
 * `fromTaskRuling` names the task ruling `session open` copied it from
 * (dogfood-18 owner rulings 4 and 14); it is absent for every ruling the
 * session's own commands add, and absent by default when one is
 * constructed. Without it the event encodes with no `fromTaskRuling` key
 * and needs format 2, as before; with it the event needs format 3, so
 * v0.2.x refuses the log as newer rather than dropping the field.
 */
export class RulingAdded extends Schema.TaggedClass<RulingAdded>()(
  "RulingAdded",
  {
    sessionId: SessionId,
    rulingId: RulingId,
    text: nonEmptyText,
    supersedes: Schema.OptionFromOptionalKey(RulingId),
    fromTaskRuling: Schema.OptionFromOptionalKey(FromTaskRuling).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
  },
) {}

/**
 * The owner overruled finding `findingId` of review `reviewOpId` in
 * session `sessionId`, with `note`, non-empty, saying why; `rulingId` is
 * the ruling appended in the same batch, whose text quotes the finding
 * (v0.2.0 design, "Commands and events", "Closing after overrules"). A
 * finding id names a finding within its review only, so the pair of
 * `reviewOpId` and `findingId` names it. An overrule stands once
 * recorded, whatever later supersedes its ruling. v0.1.1 does not decode
 * it, so it raises a log at format 1 to 2.
 */
export class FindingOverruled extends Schema.TaggedClass<FindingOverruled>()(
  "FindingOverruled",
  {
    sessionId: SessionId,
    reviewOpId: OpId,
    findingId: nonEmptyText,
    rulingId: RulingId,
    note: nonEmptyText,
  },
) {}

/**
 * The owner granted `count` more correction rounds to session
 * `sessionId`, with `note`, never empty or blank, saying why (v0.2.0
 * design, "The correction limit"; owner ruling of 2026-11-25). `count` is
 * a safe integer of at least 1. The session's correction limit is
 * `maxCorrections` plus the counts of its grants; a grant counts only in
 * its own session. Appended by `rounds grant`. v0.1.1 does not decode
 * it, so it raises a log at format 1 to 2.
 */
export class RoundsGranted extends Schema.TaggedClass<RoundsGranted>()(
  "RoundsGranted",
  {
    sessionId: SessionId,
    count: RoundCount,
    note: GrantNote,
  },
) {}

/**
 * The exact brief attempt `opId` was launched with (review item B14):
 * its bytes, published at `briefPath` before this record, and their
 * SHA-256. Appended in batch I, right after the attempt's `Intended`, so
 * an attempt that may have started always has its brief on record.
 */
export class BriefRecorded extends Schema.TaggedClass<BriefRecorded>()(
  "BriefRecorded",
  {
    sessionId: SessionId,
    opId: OpId,
    briefPath: pathText,
    briefSha256: Sha256,
  },
) {}

/**
 * Review `opId`'s Codex rollout (dogfood-9 owner ruling 8): the one file
 * `rollout-*-<threadId>.jsonl` under the reviewer's `CODEX_HOME/sessions`,
 * found at `sourcePath` for the one thread the review's stream started,
 * copied to `rolloutPath` in the state directory before this record, with
 * the copy's SHA-256. The rollout holds what the review loaded: its
 * instructions, its skill catalog, its model and effort. Appended in batch
 * F after `Finished`, `ReportRecorded` and any `FindingsRecorded`. v0.1.1
 * does not decode it, so it raises a log at format 1 to 2.
 */
export class ReviewRolloutRecorded extends Schema.TaggedClass<ReviewRolloutRecorded>()(
  "ReviewRolloutRecorded",
  {
    sessionId: SessionId,
    opId: OpId,
    threadId: ThreadId,
    sourcePath: pathText,
    rolloutPath: pathText,
    rolloutSha256: Sha256,
  },
) {}

/**
 * Review `opId`'s rollout was not recorded; `reason` says why, in free
 * text (dogfood-9 owner ruling 8): the stream named no thread or more
 * than one, no matching file or more than one was found, or the file
 * could not be read or its copy published. The review's outcome and the
 * command's success are as they would be without it. Appended in batch F
 * where {@link ReviewRolloutRecorded} would be. v0.1.1 does not decode
 * it, so it raises a log at format 1 to 2.
 */
export class ReviewRolloutMissing extends Schema.TaggedClass<ReviewRolloutMissing>()(
  "ReviewRolloutMissing",
  {
    sessionId: SessionId,
    opId: OpId,
    reason: Schema.String,
  },
) {}

/** The worktree's covered contents as tree `tree`, after attempt `forOpId`. */
export class SnapshotTaken extends Schema.TaggedClass<SnapshotTaken>()(
  "SnapshotTaken",
  { sessionId: SessionId, forOpId: OpId, tree: Revision },
) {}

/**
 * Session `sessionId`'s tree `tree` at `point` (the open, an attempt's
 * start or its end) is kept as a commit on ref `ref`, written before this
 * record with the old value required absent, so a recorded tree is always
 * referenced (v0.2.0 design, "What is kept"; dogfood-8 owner ruling 2).
 * `excludeDigest` is the SHA-256 of `.git/info/exclude` in the common git
 * directory when the tree was taken, or of the empty input when the file
 * was absent; a restore refuses when it differs. `SnapshotTaken` keeps its
 * own meaning. v0.1.1 does not decode it, so it raises a log at format 1
 * to 2: `session open` appends one, so the first session opened by v0.2.0
 * raises the log.
 */
export class SnapshotKept extends Schema.TaggedClass<SnapshotKept>()(
  "SnapshotKept",
  {
    sessionId: SessionId,
    point: KeptPoint,
    tree: Revision,
    ref: KeptRef,
    excludeDigest: Sha256,
  },
) {}

/**
 * The owner's reason for a retry or a back-up: text with at least one
 * character that is not whitespace, so never empty or blank, as a grant's
 * note (dogfood-8b owner ruling 2).
 */
const restoreNote = Schema.String.check(Schema.isPattern(/\S/))

/** A path the restore names, never empty. */
const restorePaths = Schema.Array(pathText)

/**
 * `retry` asked to restore session `sessionId`'s worktree to the tree
 * attempt `endedOpId` started from, `tree`, kept with the digest of
 * `.git/info/exclude` `excludeDigest` (its `SnapshotKept(KeptAtStart)`),
 * with the owner's `note` (v0.2.0 design, "Retry"; dogfood-8b owner ruling
 * 2). Appended after the rules and the restore's pre-check allowed it and
 * before the restore runs (intent before effect). Until a `StepRetried`
 * follows, the session is held. v0.1.1 does not decode it, so it raises a
 * log at format 1 to 2.
 */
export class RetryRequested extends Schema.TaggedClass<RetryRequested>()(
  "RetryRequested",
  {
    sessionId: SessionId,
    endedOpId: OpId,
    tree: Revision,
    excludeDigest: Sha256,
    note: restoreNote,
  },
) {}

/**
 * The restore a `RetryRequested` asked for reached its tree exactly: the
 * ended attempt `endedOpId` is withdrawn, on no line of session
 * `sessionId`, and the session returns to the state before its `Intended`
 * (v0.2.0 design, "Retry", claim C5). v0.1.1 does not decode it, so it
 * raises a log at format 1 to 2.
 */
export class StepRetried extends Schema.TaggedClass<StepRetried>()(
  "StepRetried",
  {
    sessionId: SessionId,
    endedOpId: OpId,
  },
) {}

/**
 * The restore of a retry of `endedOpId` ran and the worktree's fresh
 * snapshot differs from the target at `paths`; `messages` are what each
 * failed git step printed. Session `sessionId` stays held until a rerun of
 * `retry` reaches the tree. v0.1.1 does not decode it, so it raises a log
 * at format 1 to 2.
 */
export class RetryIncomplete extends Schema.TaggedClass<RetryIncomplete>()(
  "RetryIncomplete",
  {
    sessionId: SessionId,
    endedOpId: OpId,
    paths: restorePaths,
    messages: Schema.Array(Schema.String),
  },
) {}

/**
 * The restore of a retry of `endedOpId` ran and its result could not be
 * verified (the fresh snapshot could not be taken, or the differing paths
 * could not be read); `reason` says why (dogfood-8b owner ruling 2, one
 * unverified event per command). Session `sessionId` stays held. v0.1.1
 * does not decode it, so it raises a log at format 1 to 2.
 */
export class RetryUnverified extends Schema.TaggedClass<RetryUnverified>()(
  "RetryUnverified",
  {
    sessionId: SessionId,
    endedOpId: OpId,
    reason: Schema.String,
  },
) {}

/** A back-up's target, defined beside the `back-up` command (dogfood-8c owner ruling 2); see session.ts. */
export { BackUpTarget, BackUpToAttempt, BackUpToOpen } from "./session.ts"

/**
 * `back-up` asked to restore session `sessionId`'s worktree to `target`'s
 * kept tree `tree`, kept with the digest of `.git/info/exclude`
 * `excludeDigest`, with the owner's `note`; `keepCount` is the owner's
 * `--keep-count`: whether the corrections the back-up supersedes stay
 * counted toward the limit (owner ruling of 2026-11-25; v0.2.0 design,
 * "Back-up"). Until a `BackedUp` follows, the session is held. v0.1.1
 * does not decode it, so it raises a log at format 1 to 2.
 */
export class BackUpRequested extends Schema.TaggedClass<BackUpRequested>()(
  "BackUpRequested",
  {
    sessionId: SessionId,
    target: BackUpTarget,
    tree: Revision,
    excludeDigest: Sha256,
    keepCount: Schema.Boolean,
    note: restoreNote,
  },
) {}

/**
 * The restore a `BackUpRequested` asked for reached its tree exactly:
 * session `sessionId`'s position moves to `target`, every attempt after it
 * is superseded, and any rejection is cleared (v0.2.0 design, "Back-up",
 * claim C6). v0.1.1 does not decode it, so it raises a log at format 1 to
 * 2.
 */
export class BackedUp extends Schema.TaggedClass<BackedUp>()("BackedUp", {
  sessionId: SessionId,
  target: BackUpTarget,
}) {}

/**
 * The restore of a back-up to `target` ran and the worktree's fresh
 * snapshot differs from the target at `paths`; `messages` are what each
 * failed git step printed. Session `sessionId` stays held. v0.1.1 does
 * not decode it, so it raises a log at format 1 to 2.
 */
export class BackUpIncomplete extends Schema.TaggedClass<BackUpIncomplete>()(
  "BackUpIncomplete",
  {
    sessionId: SessionId,
    target: BackUpTarget,
    paths: restorePaths,
    messages: Schema.Array(Schema.String),
  },
) {}

/**
 * The restore of a back-up to `target` ran and its result could not be
 * verified; `reason` says why. Session `sessionId` stays held. v0.1.1
 * does not decode it, so it raises a log at format 1 to 2.
 */
export class BackUpUnverified extends Schema.TaggedClass<BackUpUnverified>()(
  "BackUpUnverified",
  {
    sessionId: SessionId,
    target: BackUpTarget,
    reason: Schema.String,
  },
) {}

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

/** The owner refused to hand attempt `fromOpId`'s result on; `note` says why. */
export class HandoffRejected extends Schema.TaggedClass<HandoffRejected>()(
  "HandoffRejected",
  { sessionId: SessionId, fromOpId: OpId, note: Schema.String },
) {}

/**
 * The tree review `reviewOpId` was given, `reviewedTree`, compared with a
 * fresh snapshot, `currentTree`, at the next handoff. Written only when
 * they are equal; equality shows only that the covered contents match at
 * both ends.
 */
export class ReviewChecked extends Schema.TaggedClass<ReviewChecked>()(
  "ReviewChecked",
  {
    sessionId: SessionId,
    reviewOpId: OpId,
    reviewedTree: Revision,
    currentTree: Revision,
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
