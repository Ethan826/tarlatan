// The commands of the assisted session and the data they carry, apart from
// session.ts because the commands are the facade's vocabulary.
import { Schema } from "effect"
import { OpId, RulingId } from "./ids.ts"

/**
 * `ruling add --text <t> [--supersedes <id>]`: records an owner ruling
 * that every later brief lists (v0.2.0 design, "Commands and events").
 * `supersedes` names the earlier ruling it replaces, if any; the rules
 * read only that, so the text is not part of the command.
 */
export class AddRuling extends Schema.TaggedClass<AddRuling>()("AddRuling", {
  supersedes: Schema.Option(RulingId),
}) {}
/**
 * `overrule [<reviewOpId>:]<findingId> --note <reason>`: overrules finding
 * `findingId` of the review awaiting its handoff, which also records a
 * ruling (v0.2.0 design, "Closing after overrules"). `reviewOpId` is the
 * review a qualified id names, none for a bare id (dogfood-14 owner ruling
 * 6); the rules refuse a review other than the awaited one. The note is
 * not part of the command; the rules read only the finding and its review.
 */
export class Overrule extends Schema.TaggedClass<Overrule>()("Overrule", {
  findingId: Schema.String.check(Schema.isNonEmpty()),
  reviewOpId: Schema.Option(OpId),
}) {}

/**
 * `retry --note <reason> --attest`: restores the worktree to the tree the
 * one ended attempt of an `Interrupted` session started from and
 * withdraws that attempt (v0.2.0 design, "Retry"; dogfood-8b). The note
 * and the attestation are not part of the command; the rules read the
 * attestation from the checks.
 */
export class Retry extends Schema.TaggedClass<Retry>()("Retry", {}) {}

/**
 * A back-up to the session's open: its open tree, and the state
 * `OpenNoAttempt`.
 */
export class BackUpToOpen extends Schema.TaggedClass<BackUpToOpen>()(
  "BackUpToOpen",
  {},
) {}

/**
 * A back-up to finished attempt `opId`: the tree a review was given, or
 * the end tree of an implementation or a correction, and the state
 * awaiting its handoff.
 */
export class BackUpToAttempt extends Schema.TaggedClass<BackUpToAttempt>()(
  "BackUpToAttempt",
  { opId: OpId },
) {}

/**
 * Where a back-up returns the session (v0.2.0 design, "Back-up";
 * dogfood-8b owner ruling 2): the open or one attempt, as tagged classes,
 * never a string vocabulary. Defined here, beside the command that names
 * it, and re-exported by the events (dogfood-8c owner ruling 2), so the
 * command and the events share it without an import cycle.
 */
export const BackUpTarget = Schema.Union([BackUpToOpen, BackUpToAttempt])
/** A back-up's target; see {@link BackUpTarget}. */
export type BackUpTarget = typeof BackUpTarget.Type

/**
 * `back-up <target> [--keep-count] --note <reason> --attest`: restores the
 * worktree to `target`'s kept tree and returns the session there, as if
 * the later attempts had not happened (v0.2.0 design, "Back-up";
 * dogfood-8c). `keepCount` is `--keep-count`: whether the corrections the
 * back-up supersedes stay counted. The note and the attestation are not
 * part of the command; the rules read the attestation from the checks.
 */
export class BackUp extends Schema.TaggedClass<BackUp>()("BackUp", {
  target: BackUpTarget,
  keepCount: Schema.Boolean,
}) {}

/**
 * `task review <task file> [--include <file>]...`: the chosen client reviews
 * a task
 * file before a session opens, with or without a session open (dogfood-17;
 * design "The commands"). The rules read no argument of it, so the files
 * are not part of the command.
 */
export class TaskReview extends Schema.TaggedClass<TaskReview>()(
  "TaskReview",
  {},
) {}

/**
 * `task ruling add --task <task file> --text <text> ...`: records an owner
 * ruling on a task file by its path, outside any session, with or without
 * one open (dogfood-18 owner ruling 1). Its rules are the lock and no held
 * restore, and nothing else; they read no argument of it, so the task,
 * the text, `--supersedes` and `--settles` are not part of the command.
 * It is not the session's `ruling add` and never touches the session.
 */
export class AddTaskRuling extends Schema.TaggedClass<AddTaskRuling>()(
  "AddTaskRuling",
  {},
) {}

/**
 * A number of correction rounds the owner grants: a safe integer
 * (`Schema.Int` refuses any other) of at least 1 (v0.2.0 design, "The
 * correction limit").
 */
export const RoundCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))

/**
 * `rounds grant <n> --note <reason>`: raises the open session's
 * correction limit by `count` (v0.2.0 design, "The correction limit"). The
 * note is not part of the command; the rules read only the state.
 */
export class GrantRounds extends Schema.TaggedClass<GrantRounds>()(
  "GrantRounds",
  {
    count: RoundCount,
  },
) {}

/**
 * The owner's reason for a grant of rounds: text with at least one
 * character that is not whitespace, so never empty or blank.
 */
export const GrantNote = Schema.String.check(Schema.isPattern(/\S/))

/**
 * `change --by owner|coordinator --note <reason>`: logs a hand edit made
 * between steps as a `ChangeRecorded`, making the snapshot the session's
 * current tree (shared session record design, section 2; dogfood-22 owner
 * ruling 10). It launches nothing and takes no grant. The author and the
 * note are not part of the command; the rules read only the state and the
 * observations.
 */
export class LogChange extends Schema.TaggedClass<LogChange>()(
  "LogChange",
  {},
) {}

/**
 * `check [--again] [--follow]`: runs the configured checks on a fresh
 * export of the session's current tree (shared session record design,
 * section 4; dogfood-26 ruling 3). `again` is `--again`, which lets a
 * completed check of the same tree run again. It takes no grant.
 */
export class RunCheck extends Schema.TaggedClass<RunCheck>()("RunCheck", {
  again: Schema.Boolean,
}) {}

/**
 * `check waive --note <reason>`: waives the check of the session's
 * current tree (design section 4; dogfood-26 ruling 7). The note is not
 * part of the command; the rules read only the state and the checks.
 */
export class WaiveCheck extends Schema.TaggedClass<WaiveCheck>()(
  "WaiveCheck",
  {},
) {}
