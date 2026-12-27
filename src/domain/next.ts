// What `next` reports (dogfood-14 owner rulings 4 and 5): where the
// session stands, and which commands its rules allow now. Program builds
// it from what `status` reads, Features decides each verdict with the
// command rules, Format renders it as text, and `--json` encodes it
// through this schema. A refusal is carried as its tag, never as the
// whole refusal: the reasons' fields are `status`'s to show.
import { Effect, Option, Schema } from "effect"
import { Client } from "./clients.ts"
import { FindingLedgerField } from "./finding-ledger-report.ts"
import { OpId, TrancheId } from "./ids.ts"
import { StepOutcome } from "./outcomes.ts"
import { ReviewScope } from "./review-scope.ts"
import { Role } from "./roles.ts"
import { SessionCommand, SessionId } from "./session.ts"

/**
 * One finding of the awaited review as `next` and `status` show it
 * (dogfood-14 owner rulings 4 and 7): its qualified id,
 * `<reviewOpId>:<findingId>`, which `overrule` takes, its severity as the
 * reviewer wrote it, and whether the owner overruled it.
 */
export const AwaitedFinding = Schema.Struct({
  qualifiedId: Schema.String,
  severity: Schema.String,
  overruled: Schema.Boolean,
})
/** One finding of the awaited review; see {@link AwaitedFinding}. */
export type AwaitedFinding = typeof AwaitedFinding.Type

/** The open session `next` reports on: its id and its tranche. */
export const NextSession = Schema.Struct({
  sessionId: SessionId,
  tranche: TrancheId,
})
/** The open session `next` reports on; see {@link NextSession}. */
export type NextSession = typeof NextSession.Type

/**
 * The last attempt on the session's current line (dogfood-14 owner ruling
 * 4): its role, its operation, its outcome and whether that outcome lets
 * the session go on.
 */
export const LastAttempt = Schema.Struct({
  role: Role,
  opId: OpId,
  outcome: StepOutcome,
  usable: Schema.Boolean,
})
/** The last attempt on the current line; see {@link LastAttempt}. */
export type LastAttempt = typeof LastAttempt.Type

/**
 * The open session's correction rounds (dogfood-14 owner ruling 4): the
 * corrections counted (`session.corrections`), the limit with every grant
 * of rounds included, and how many remain, never below 0.
 */
export const NextRounds = Schema.Struct({
  used: Schema.Int,
  limit: Schema.Int,
  remaining: Schema.Int,
})
/** The open session's rounds; see {@link NextRounds}. */
export type NextRounds = typeof NextRounds.Type

/**
 * The awaited review (dogfood-14 owner ruling 4): the review whose
 * correction the state awaits, else the last review on the current line,
 * with every finding it recorded, in the reviewer's order.
 */
export const AwaitedReview = Schema.Struct({
  opId: OpId,
  findings: Schema.Array(AwaitedFinding),
})
/** The awaited review; see {@link AwaitedReview}. */
export type AwaitedReview = typeof AwaitedReview.Type

/** The rules allow the command now, with the presumed checks. */
export class NextAllowed extends Schema.TaggedClass<NextAllowed>()(
  "NextAllowed",
  {},
) {}

/**
 * The rules refuse the command now; `refusals` are the tags of their reasons,
 * in the rules' order.
 */
export class NextRefused extends Schema.TaggedClass<NextRefused>()(
  "NextRefused",
  {
    refusals: Schema.NonEmptyArray(Schema.String),
  },
) {}
/** A verdict `next` shows; see {@link NextVerdict}. */
export type NextVerdict = typeof NextVerdict.Type
/** One line of `next`'s verdicts; see {@link NextLine}. */
export type NextLine = typeof NextLine.Type
/** What `next` reports; see {@link NextReport}. */
export type NextReport = typeof NextReport.Type

const nextAllowedWithWaiveClass = Schema.TaggedClass<NextAllowedWithWaive>()
/**
 * The rules allow the launch only through the waiver step: a quota hold
 * of its client is in place, so it runs with `--waive` (dogfood-14 owner
 * ruling 2).
 */
export class NextAllowedWithWaive extends nextAllowedWithWaiveClass(
  "NextAllowedWithWaive",
  {},
) {}

/** A verdict `next` shows; see the members. */
export const NextVerdict = Schema.Union([
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
])

/**
 * The review the schedule names for `next`'s `review` line (dogfood-24
 * owner ruling 14): its client and scope.
 */
export const ScheduledReview = Schema.Struct({
  client: Client,
  scope: ReviewScope,
})
/** The scheduled review; see {@link ScheduledReview}. */
export type ScheduledReview = typeof ScheduledReview.Type

/**
 * One command, with the arguments `next` judged it with, and the rules'
 * verdict. `scheduled` is, on the `review` line, the review the schedule
 * names, which the verdict judges by its client's pin and hold (dogfood-24
 * owner ruling 14); none on every other line and where the schedule names
 * no review, and absent from the JSON then. `editor` is, on the
 * `implement` and `correct` lines of an open session, the session's
 * editor for that step, which the verdict judges (Codex editing design,
 * "Lifting the refusal"; review finding R4 of 2026-12-08); none and
 * absent from the JSON otherwise.
 */
export class JudgedCommand extends Schema.TaggedClass<JudgedCommand>()(
  "JudgedCommand",
  {
    command: SessionCommand,
    verdict: NextVerdict,
    scheduled: Schema.OptionFromOptionalKey(ScheduledReview).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
    editor: Schema.OptionFromOptionalKey(Client).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
  },
) {}

const noIncompleteAttemptClass = Schema.TaggedClass<NoIncompleteAttempt>()
/**
 * The `step-ended` line when the session has no incomplete attempt: no
 * operation to name, so no verdict is judged (dogfood-14 owner ruling 3).
 */
export class NoIncompleteAttempt extends noIncompleteAttemptClass(
  "NoIncompleteAttempt",
  {},
) {}

/** One line of `next`'s verdicts; see the members. */
export const NextLine = Schema.Union([JudgedCommand, NoIncompleteAttempt])

/**
 * The state directory has no project log: `next` names the directory and
 * the log it looked for, as `status` does, and judges only the commands
 * that can run without a log, on the empty state (dogfood-19 owner ruling
 * 6): `task ruling add`, which creates the log.
 */
export class NextStateMissing extends Schema.TaggedClass<NextStateMissing>()(
  "NextStateMissing",
  {
    stateDir: Schema.String,
    logPath: Schema.String,
    lines: Schema.Array(NextLine),
  },
) {}

/**
 * Where the session stands and what its rules allow (dogfood-14 owner
 * rulings 3 and 4). `state` is the name of the session state; `session`
 * is the open session, none with none open; `lastAttempt`, `rounds` and
 * `awaitedReview` are none with no session open or none to show;
 * `handoff` is the path of the last attempt's handoff and `findingsDraft`
 * the session's findings draft, each only when its file exists. `gateOwed`
 * is the gate client while the schedule owes the gate review (dogfood-23
 * owner ruling 12; since dogfood-24 whenever `nextReview` owes it, an
 * unusable gate attempt awaiting `back-up` included), so the `review` line
 * is the gate review; none otherwise, and none by default. Then one line
 * per command, in a fixed order. `findingLedger` is `status`'s field of
 * that name (dogfood-54 ruling 6), empty by default and when decoded from
 * JSON without it.
 */
export class NextSummary extends Schema.TaggedClass<NextSummary>()(
  "NextSummary",
  {
    state: Schema.String,
    session: Schema.Option(NextSession),
    lastAttempt: Schema.Option(LastAttempt),
    rounds: Schema.Option(NextRounds),
    awaitedReview: Schema.Option(AwaitedReview),
    handoff: Schema.Option(Schema.String),
    findingsDraft: Schema.Option(Schema.String),
    gateOwed: Schema.Option(Client).pipe(
      Schema.withConstructorDefault(Effect.succeed(Option.none())),
    ),
    lines: Schema.Array(NextLine),
    findingLedger: FindingLedgerField,
  },
) {}

/** What `next` reports; see the members. */
export const NextReport = Schema.Union([NextStateMissing, NextSummary])

/**
 * What `next` judges `overrule` with when it has no finding id to offer:
 * the literal placeholder, bare (dogfood-14 owner ruling 3, the owner's
 * ruling R8). Domain holds it because Features judges with it and Format
 * prints it as it is.
 */
export const placeholderFindingId = "<findingId>"
