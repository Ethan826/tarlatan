// The commands the CLI reads (plans "Slice A1" and "Slice A2", facade),
// each mapped to one Program call in cli.ts. They carry the owner's words
// as given and decide nothing; `--attest` in particular is passed on, and
// Program refuses a handoff without it.
import { Effect, Schema } from "effect"
import { ChangeAuthor, ChangeNote } from "../domain/change-events.ts"
import {
  GrantId,
  OpId,
  RulingId,
  TaskRulingId,
  TrancheId,
} from "../domain/ids.ts"
import { CloseKind, Review } from "../domain/session.ts"
import { BackUpTarget, RoundCount } from "../domain/session-commands.ts"
import { SettledFinding } from "../domain/task-rulings.ts"

/** `worktree create`: create and record the supervisor worktree. */
export class CreateWorktree extends Schema.TaggedClass<CreateWorktree>()(
  "CreateWorktree",
  {},
) {}
/** `session open --tranche <id> --task <path>`. */
export class OpenSession extends Schema.TaggedClass<OpenSession>()(
  "OpenSession",
  {
    tranche: TrancheId,
    taskFile: Schema.String,
  },
) {}
/**
 * `implement [--waive] [--follow]`; `follow` asks for the client's stream
 * on stderr (dogfood-19 owner ruling 2).
 */
export class RunImplement extends Schema.TaggedClass<RunImplement>()(
  "RunImplement",
  { waive: Schema.Boolean, follow: Schema.Boolean },
) {}
/**
 * `review [--client <c>] [--scope <s>] [--reason <text>] [--waive]
 * [--attest] [--follow]`; `command` carries the three flags, none by default.
 */
export class RunReview extends Schema.TaggedClass<RunReview>()("RunReview", {
  waive: Schema.Boolean,
  attest: Schema.Boolean,
  follow: Schema.Boolean,
  command: Review.pipe(
    Schema.withConstructorDefault(Effect.succeed(new Review())),
  ),
}) {}
/** `correct --findings <file> [--waive] [--attest] [--follow]`. */
export class RunCorrect extends Schema.TaggedClass<RunCorrect>()("RunCorrect", {
  findingsFile: Schema.String,
  waive: Schema.Boolean,
  attest: Schema.Boolean,
  follow: Schema.Boolean,
}) {}
/** `reject [--note <text>]`. */
export class RejectHandoff extends Schema.TaggedClass<RejectHandoff>()(
  "RejectHandoff",
  { note: Schema.String },
) {}
/** `status`. */
export class ShowStatus extends Schema.TaggedClass<ShowStatus>()(
  "ShowStatus",
  {},
) {}
/** `step-ended <opId> --grant <grantId>`. */
export class EndStep extends Schema.TaggedClass<EndStep>()("EndStep", {
  opId: OpId,
  grantId: GrantId,
}) {}
/** `session close --abandoned|--interrupted|--unconverged [--note <text>]`. */
export class CloseSession extends Schema.TaggedClass<CloseSession>()(
  "CloseSession",
  {
    how: CloseKind,
    note: Schema.String,
  },
) {}
/**
 * `session close --finished [--attest] [--without-gate] [--note <text>]`;
 * `withoutGate` false by default.
 */
export class FinishSession extends Schema.TaggedClass<FinishSession>()(
  "FinishSession",
  {
    note: Schema.String,
    attest: Schema.Boolean,
    withoutGate: Schema.Boolean.pipe(
      Schema.withConstructorDefault(Effect.succeed(false)),
    ),
  },
) {}

/**
 * `ruling add --text <t> [--supersedes <id>]`: the text as given, non-blank.
 */
export class RecordRuling extends Schema.TaggedClass<RecordRuling>()(
  "RecordRuling",
  {
    text: Schema.String,
    supersedes: Schema.Option(RulingId),
  },
) {}
/**
 * `overrule [<reviewOpId>:]<findingId> --note <reason>`: the finding id,
 * the review a qualified id names (none for a bare id, dogfood-14), and
 * the note as given, non-blank.
 */
export class OverruleFinding extends Schema.TaggedClass<OverruleFinding>()(
  "OverruleFinding",
  {
    findingId: Schema.String,
    note: Schema.String,
    reviewOpId: Schema.Option(OpId),
  },
) {}

/**
 * `next [--json]`: the session's summary and verdicts, as text or, with
 * `--json`, as JSON (dogfood-14).
 */
export class ShowNext extends Schema.TaggedClass<ShowNext>()("ShowNext", {
  json: Schema.Boolean,
}) {}

/**
 * `retry --note <reason> --attest`: the note as given, non-blank, and the
 * attestation, which the parser requires.
 */
export class RunRetry extends Schema.TaggedClass<RunRetry>()("RunRetry", {
  note: Schema.String,
  attest: Schema.Boolean,
}) {}

/**
 * `back-up <target> [--keep-count] --note <reason> --attest`: the target,
 * the open or an attempt's opId, whether `--keep-count` was given, the
 * note as given, non-blank, and the attestation, which the parser
 * requires.
 */
export class RunBackUp extends Schema.TaggedClass<RunBackUp>()("RunBackUp", {
  target: BackUpTarget,
  keepCount: Schema.Boolean,
  note: Schema.String,
  attest: Schema.Boolean,
}) {}

/**
 * `task review <task file> [--include <file>]... [--follow]` (dogfood-17;
 * dogfood-19 owner ruling 2): the task file and each include as the owner
 * wrote them, in their order, and whether `--follow` was given.
 */
export class RunTaskReview extends Schema.TaggedClass<RunTaskReview>()(
  "RunTaskReview",
  {
    taskFile: Schema.String,
    includes: Schema.Array(Schema.String),
    follow: Schema.Boolean,
  },
) {}

/**
 * `task status <task file> [--json]` (dogfood-17): the task file as written,
 * and whether to print JSON.
 */
export class ShowTaskStatus extends Schema.TaggedClass<ShowTaskStatus>()(
  "ShowTaskStatus",
  {
    taskFile: Schema.String,
    json: Schema.Boolean,
  },
) {}

/**
 * `task ruling add --task <task file> --text <text> [--supersedes <id>]
 * [--settles <opId>:<findingId>]...` (dogfood-18 owner ruling 1): the task
 * file as written, the text as given, non-blank, the ruling it
 * supersedes, if any, and each settled finding in the owner's order.
 */
export class RecordTaskRuling extends Schema.TaggedClass<RecordTaskRuling>()(
  "RecordTaskRuling",
  {
    taskFile: Schema.String,
    text: Schema.String,
    supersedes: Schema.Option(TaskRulingId),
    settles: Schema.Array(SettledFinding),
  },
) {}

/**
 * `await [<opId>] [--timeout <seconds>]` (dogfood-21 owner ruling 5): the
 * operation to wait on, none to wait on the one running, and the timeout
 * in whole seconds, from 1 to 604,800, none for no limit.
 */
export class AwaitOperation extends Schema.TaggedClass<AwaitOperation>()(
  "AwaitOperation",
  {
    opId: Schema.Option(OpId),
    timeoutSeconds: Schema.Option(Schema.Int),
  },
) {}

/**
 * `change --by owner|coordinator --note <reason>` (dogfood-22 owner ruling
 * 9): who made the edit and the note, decoded, kept as given.
 */
export class RecordChange extends Schema.TaggedClass<RecordChange>()(
  "RecordChange",
  { by: ChangeAuthor, note: ChangeNote },
) {}

/** Any command the CLI reads. */
export type CliCommand =
  | RecordChange
  | AwaitOperation
  | RecordTaskRuling
  | RunTaskReview
  | ShowTaskStatus
  | RunBackUp
  | RunRetry
  | RecordRuling
  | OverruleFinding
  | GrantRoundsCommand
  | CreateWorktree
  | OpenSession
  | RunImplement
  | RunReview
  | RunCorrect
  | RejectHandoff
  | ShowStatus
  | ShowNext
  | EndStep
  | CloseSession
  | FinishSession

const grantRoundsCommandClass = Schema.TaggedClass<GrantRoundsCommand>()

/**
 * `rounds grant <n> --note <reason>`: the count, a safe integer of at
 * least 1, and the note as given, non-blank.
 */
export class GrantRoundsCommand extends grantRoundsCommandClass(
  "GrantRoundsCommand",
  {
    count: RoundCount,
    note: Schema.String,
  },
) {}
