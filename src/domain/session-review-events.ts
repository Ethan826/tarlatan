// The session's review events: findings, rulings, rounds, the brief and the
// review rollout, apart from session-events.ts because they are the review's
// records, not the session's own.
import { Effect, Option, Schema } from "effect"
import { Findings } from "./findings.ts"
import { OpId, RulingId, TaskRulingId, ThreadId } from "./ids.ts"
import { GrantNote, RoundCount } from "./session-commands.ts"
import { SessionId, Sha256 } from "./session.ts"
import { pathText, nonEmptyText } from "./session-event-fields.ts"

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

const overruledElsewhereClass = Schema.TaggedClass<FindingOverruledElsewhere>()
/**
 * The owner overruled finding `findingId` of review `reviewOpId` in
 * session `sessionId` outside that review's correction (dogfood-55; design
 * 41a, "Overrule, of any finding"): a finding of a superseded or stopped
 * review, one a correction left out, or one of a review from before
 * `FindingsRecorded`. The fields are those of {@link FindingOverruled}.
 * It changes what the finding ledger says of the finding, and since
 * dogfood-56 which settlements a brief lists (ruling 14). Two command
 * rules read it, each through the ledger Program passes it as a fact:
 * `overrule`'s (rulings 6 and 10), so that a finding overruled elsewhere
 * is not overruled elsewhere again; and step 2 of `change --settles`
 * (dogfood-56 ruling 7), which refuses to settle such a finding with
 * `FindingOverruledAlready`. Every other rule ignores it (ruling 5),
 * `review`'s after a settlement included (dogfood-56 R5). No release
 * before dogfood-55 decodes it, so it needs log format 6, and one that
 * knows only 5 refuses the log as newer.
 */
export class FindingOverruledElsewhere extends overruledElsewhereClass(
  "FindingOverruledElsewhere",
  {
    sessionId: SessionId,
    reviewOpId: OpId,
    findingId: nonEmptyText,
    rulingId: RulingId,
    note: nonEmptyText,
  },
) {}

/**
 * The overrule `overrule` appends, of either kind (dogfood-55 ruling 8):
 * the command prints it as it prints any event it appended.
 */
export const OverruleAppended = Schema.Union([
  FindingOverruled,
  FindingOverruledElsewhere,
])
/** An overrule of either kind; see {@link OverruleAppended}. */
export type OverruleAppended = typeof OverruleAppended.Type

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

const reviewRolloutRecordedClass = Schema.TaggedClass<ReviewRolloutRecorded>()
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
export class ReviewRolloutRecorded extends reviewRolloutRecordedClass(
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

const reviewRolloutMissingClass = Schema.TaggedClass<ReviewRolloutMissing>()
/**
 * Review `opId`'s rollout was not recorded; `reason` says why, in free
 * text (dogfood-9 owner ruling 8): the stream named no thread or more
 * than one, no matching file or more than one was found, or the file
 * could not be read or its copy published. The review's outcome and the
 * command's success are as they would be without it. Appended in batch F
 * where {@link ReviewRolloutRecorded} would be. v0.1.1 does not decode
 * it, so it raises a log at format 1 to 2.
 */
export class ReviewRolloutMissing extends reviewRolloutMissingClass(
  "ReviewRolloutMissing",
  {
    sessionId: SessionId,
    opId: OpId,
    reason: Schema.String,
  },
) {}
