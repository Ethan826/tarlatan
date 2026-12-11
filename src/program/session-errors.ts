// Why an assisted-session command stopped without finishing (plan
// "Commands and their prerequisites", "Write protocol"). Each is a typed
// failure the facade reports; each states what was written before it.
import { Schema } from "effect"
import { Client } from "../domain/clients.ts"
import {
  BackUpIncomplete,
  BackUpUnverified,
  RetryIncomplete,
  RetryUnverified,
} from "../domain/events.ts"
import { GrantId, OpId } from "../domain/ids.ts"
import { RestoreRefused } from "../domain/restore.ts"
import { Refusal } from "../features/command-rules.ts"

/**
 * The command rules refused the command for every reason in `reasons`
 * (plan "Commands and their prerequisites"). Only the settle step's
 * ledger writes, if any, happened before it.
 */
export class CommandRefused extends Schema.TaggedError<CommandRefused>()(
  "CommandRefused",
  {
    reasons: Schema.NonEmptyArray(Refusal),
  },
) {}

/**
 * The restore's pre-check refused `retry` (v0.2.0 design, "The restore",
 * step 1; dogfood-8b owner ruling 7): `refusal` names the check and the
 * paths to move. Nothing was appended and nothing in the worktree was
 * touched; the owner moves the paths and runs `retry` again.
 */
export class RetryRefused extends Schema.TaggedError<RetryRefused>()(
  "RetryRefused",
  {
    refusal: RestoreRefused,
  },
) {}

/**
 * `retry` ran the restore and appended `event`, an incomplete or
 * unverified result: the session stays held, and the owner fixes the
 * paths and runs `retry` again or closes `--interrupted` (owner ruling of
 * 2026-11-29 on review I5). The facade prints it on stderr with exit 1, as
 * every failure.
 */
export class RetryHeld extends Schema.TaggedError<RetryHeld>()("RetryHeld", {
  event: Schema.Union([RetryIncomplete, RetryUnverified]),
}) {}

/**
 * The restore's pre-check refused `back-up` (v0.2.0 design, "The
 * restore", step 1; dogfood-8c owner ruling 8): `refusal` names the check
 * and the paths to move. Nothing was appended and nothing in the worktree
 * was touched; a held back-up stays held. The owner moves the paths and
 * runs `back-up` again.
 */
export class BackUpRefused extends Schema.TaggedError<BackUpRefused>()(
  "BackUpRefused",
  {
    refusal: RestoreRefused,
  },
) {}

/**
 * `back-up` ran the restore and appended `event`, an incomplete or
 * unverified result: the session stays held, and the owner fixes the
 * paths and runs the same `back-up` again or closes `--abandoned`
 * (dogfood-8c owner ruling 9, the owner's ruling for `retry` applied). The
 * facade prints it on stderr with exit 1, as every failure.
 */
export class BackUpHeld extends Schema.TaggedError<BackUpHeld>()("BackUpHeld", {
  event: Schema.Union([BackUpIncomplete, BackUpUnverified]),
}) {}

/**
 * A quota hold for `provider` is in place and `--waive` was not given
 * (write protocol, step 3): nothing beyond batch Q was recorded, and the
 * owner's consent was not consumed.
 */
export class QuotaHeld extends Schema.TaggedError<QuotaHeld>()("QuotaHeld", {
  provider: Client,
}) {}

/**
 * `--waive` for `provider` was refused because a waiver is already armed
 * for another provider (`waiveAccepted`); nothing beyond batch Q was
 * written.
 */
export class WaiverRefused extends Schema.TaggedError<WaiverRefused>()(
  "WaiverRefused",
  {
    provider: Client,
  },
) {}

/**
 * Batch I could not be appended because the log moved (`PositionMoved`):
 * grant `grantId` was canceled as a lost race and nothing launched.
 */
export class LostRace extends Schema.TaggedError<LostRace>()("LostRace", {
  grantId: GrantId,
}) {}

/**
 * The session's recorded task file at `path` is missing or its hash no
 * longer matches the record; the session is close-only.
 */
export class TaskFileChanged extends Schema.TaggedError<TaskFileChanged>()(
  "TaskFileChanged",
  {
    path: Schema.String,
  },
) {}

/**
 * The file at `path`, read for its text, is not valid UTF-8 (review
 * finding R04). Its bytes are never read with U+FFFD in place of the
 * invalid ones; nothing was recorded.
 */
export class FileNotUtf8 extends Schema.TaggedError<FileNotUtf8>()(
  "FileNotUtf8",
  {
    path: Schema.String,
  },
) {}

const noWorktreeRecordedClass = Schema.TaggedError<NoWorktreeRecorded>()

/**
 * The project log names no supervisor worktree: run `worktree create` first.
 */
export class NoWorktreeRecorded extends noWorktreeRecordedClass(
  "NoWorktreeRecorded",
  {},
) {}

const recordedFileChangedClass = Schema.TaggedError<RecordedFileChanged>()

/**
 * A file the log records, at `path`, is missing or its hash no longer
 * matches the record; the session is close-only.
 */
export class RecordedFileChanged extends recordedFileChangedClass(
  "RecordedFileChanged",
  {
    path: Schema.String,
  },
) {}

const findingsFileUnreadableClass = Schema.TaggedError<FindingsFileUnreadable>()

/**
 * The owner's findings file at `path` could not be read; nothing was recorded.
 */
export class FindingsFileUnreadable extends findingsFileUnreadableClass(
  "FindingsFileUnreadable",
  {
    path: Schema.String,
    reason: Schema.String,
  },
) {}

const changePatchChangedClass = Schema.TaggedError<ChangePatchChanged>()

/**
 * The published patch of change `opId`, at `path`, no longer has the
 * SHA-256 its `ChangeRecorded` records (dogfood-25 owner ruling 14). A
 * refusal, as `FindingsFileUnreadable` is: it stops `review` or `correct`
 * before batch I, so the brief never shows a patch the log does not
 * vouch for, and every armed waiver expires.
 */
export class ChangePatchChanged extends changePatchChangedClass(
  "ChangePatchChanged",
  { opId: OpId, path: Schema.String },
) {}

const changePatchUnreadableClass = Schema.TaggedError<ChangePatchUnreadable>()

/**
 * The published patch of change `opId`, at `path`, is missing or could not
 * be read (dogfood-25 owner ruling 14). A refusal, as
 * `FindingsFileUnreadable` is: it stops `review` or `correct` before
 * batch I, and every armed waiver expires.
 */
export class ChangePatchUnreadable extends changePatchUnreadableClass(
  "ChangePatchUnreadable",
  { opId: OpId, path: Schema.String },
) {}

const briefTooLargeClass = Schema.TaggedError<BriefTooLarge>()

/**
 * The review or correction brief is `bytes` long in UTF-8 with every
 * logged change's patch shown as a pointer, more than the `limit`
 * (`maxBriefBytes`) one argument of the client's argv may hold (finding F1
 * of review mxdl9zjt-ac9eg2). A refusal, as `ChangePatchChanged` is: it
 * stops `review` or `correct` before batch I, nothing is appended but the
 * expiry of every armed waiver, and nothing launches.
 */
export class BriefTooLarge extends briefTooLargeClass("BriefTooLarge", {
  bytes: Schema.Int,
  limit: Schema.Int,
}) {}

const earlierChangeUncomparedClass =
  Schema.TaggedError<EarlierChangeUncompared>()

/**
 * The paths that differ between earlier change `opId`'s tree and the
 * brief's tree could not be read, for `ChangedPathsUnread`'s `reason`
 * (dogfood-37 ruling 3). A failure, as that one is: `review` or `correct`
 * stops before batch I, appends nothing and expires no waiver.
 */
export class EarlierChangeUncompared extends earlierChangeUncomparedClass(
  "EarlierChangeUncompared",
  { opId: OpId, reason: Schema.String },
) {}

const changedPathsUnreadClass = Schema.TaggedError<ChangedPathsUnread>()

/**
 * `git diff-tree` for the review brief's changed paths exited non-zero
 * or printed what does not decode; `reason` says which. The snapshot's
 * objects may be staged; nothing was recorded.
 */
export class ChangedPathsUnread extends changedPathsUnreadClass(
  "ChangedPathsUnread",
  {
    reason: Schema.String,
  },
) {}

const waiverNoteInvalidClass = Schema.TaggedError<WaiverNoteInvalid>()

/**
 * `session close --finished` was asked to waive the gate with `note`, which
 * is not a `ChangeNote` (dogfood-23 owner ruling 7; correction 2, finding
 * F4). The facade refuses such a note with exit 2, so only a caller past it
 * can pass one. The close stopped before it took the lock: nothing was
 * read, settled, staged or written.
 */
export class WaiverNoteInvalid extends waiverNoteInvalidClass(
  "WaiverNoteInvalid",
  {
    note: Schema.String,
  },
) {}
