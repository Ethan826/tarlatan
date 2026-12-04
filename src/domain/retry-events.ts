// The snapshot, retry and back-up events of a session, apart from
// session-events.ts because they record restoring the worktree.
import { Schema } from "effect"
import { OpId, Revision } from "./ids.ts"
import { KeptPoint, KeptRef } from "./kept-points.ts"
import { BackUpTarget } from "./session-commands.ts"
import { SessionId, Sha256 } from "./session.ts"
import { pathText } from "./session-event-fields.ts"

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
 * The owner's reason for a retry or a back-up: text with at least one
 * character that is not whitespace, so never empty or blank, as a grant's
 * note (dogfood-8b owner ruling 2).
 */
const restoreNote = Schema.String.check(Schema.isPattern(/\S/))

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

/** A path the restore names, never empty. */
const restorePaths = Schema.Array(pathText)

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
