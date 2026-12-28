// What `next` decides (dogfood-14 owner rulings 2 to 4): which commands
// it judges, with which arguments, each verdict as the command rules give
// it, the awaited review and its findings, the last attempt on the
// current line and the rounds. Pure; Program observes the checks the way
// each command's own first check does and passes them in, so no verdict
// here is a second table beside `allowed`.
import {
  Array as Arr,
  Match,
  Number as Num,
  Option,
  Record,
  Schema,
} from "effect"
import type { LedgerEntry } from "../domain/account-ledger.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { memberName } from "../domain/member-name.ts"
import {
  type AwaitedFinding,
  type AwaitedReview,
  JudgedCommand,
  type LastAttempt,
  NextAllowed,
  NextAllowedWithWaive,
  type NextLine,
  NextRefused,
  type NextRounds,
  type NextVerdict,
  NoIncompleteAttempt,
} from "../domain/next.ts"
import {
  CloseKinds,
  Correct,
  Implement,
  Reject,
  Review,
  type SessionCommand,
  SessionClose,
} from "../domain/session.ts"
import {
  AddRuling,
  AddTaskRuling,
  GrantRounds,
  Retry,
  RunCheck,
  TaskReview,
} from "../domain/session-commands.ts"
import {
  AwaitingHandoff,
  type OpenSession,
  SessionState,
} from "../domain/session-state.ts"
import { allowed } from "./command-rules.ts"
import { isOverruled, recordedFindings } from "./rulings.ts"
import { awaitsCorrection } from "./session-phases.ts"
import { editorFor, scheduledFor } from "./next-schedule.ts"
import { usable } from "./step-outcome.ts"
import {
  backUpCandidates,
  lastReviewOnLine,
  overruleTarget,
  stepEndedCandidates,
} from "./next-candidates.ts"
import { type NextCandidate } from "./next-candidates.ts"
import { type CommandChecks } from "./command-checks.ts"
import { correctionLimit } from "./correction-limit.ts"
import { Refusal } from "./command-refusals.ts"
import { attemptOf, type SessionLine } from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"

/** The rounds `next` judges `rounds grant` with (owner ruling 3). */
const grantedForVerdict = 1

/**
 * The commands `next` lists when there is no project log (dogfood-19
 * owner ruling 6): `task ruling add` alone, the one command that can
 * create the log. Every other command needs a log, or the worktree a log
 * records.
 */
export const missingLogCandidates: ReadonlyArray<NextCandidate> = [
  new AddTaskRuling(),
]

/**
 * The commands `next` lists in `state`, in order (dogfood-14 owner ruling
 * 3): `task review`, which comes before a session's first step
 * (dogfood-17 owner ruling 6); `task ruling add` (dogfood-18 owner ruling
 * 8); `implement`; `check` without `--again`, always listed and judged by
 * the rules like every line (dogfood-27 ruling 8); `review`, `correct`,
 * `reject`; `step-ended` once per
 * incomplete attempt with its grant, or the line saying there is none;
 * `session close` once per close kind; `ruling add` with no
 * `--supersedes`; `overrule` of `overruleTarget`; `rounds grant 1`;
 * `retry`; and `back-up`: under a held back-up its held target and
 * `keepCount`, otherwise each of the session's back-up targets (the open
 * first) with `keepCount` false, or the open alone with no session.
 * `ledger` is the open session's finding ledger, from which the
 * `overrule` line is chosen when no correction is awaited (dogfood-55
 * ruling 2).
 */
export const nextCandidates = (
  state: SessionState,
  ledger: ReadonlyArray<LedgerEntry>,
): ReadonlyArray<NextCandidate> => [
  new TaskReview(),
  new AddTaskRuling(),
  new Implement(),
  new RunCheck({ again: false }),
  new Review(),
  new Correct(),
  new Reject(),
  ...stepEndedCandidates(state),
  ...Arr.map(Record.values(CloseKinds), (how) => new SessionClose({ how })),
  new AddRuling({ supersedes: Option.none() }),
  overruleTarget(state, ledger),
  new GrantRounds({ count: grantedForVerdict }),
  new Retry(),
  ...backUpCandidates(state),
]

/**
 * The verdict of `command` in `state` with `checks`:
 * `allowed(command, state, checks)`, shown as allowed, allowed with
 * `--waive` when it runs only through the waiver step, or refused with the
 * tags of its reasons in the rules' order. `next` reports what the command
 * reports, phases included (dogfood-27 owner ruling R9, superseding
 * dogfood-14 owner ruling 2): Program's `checksFor` passes the presumed
 * checks alone where the command's log phase refuses, so only that phase's
 * reasons show.
 */
export const nextVerdict = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): NextVerdict =>
  Match.valueTags(allowed(command, state, checks), {
    Allowed: (verdict): NextVerdict =>
      verdict.waiverStep ? new NextAllowedWithWaive() : new NextAllowed(),
    Refused: (refused): NextVerdict =>
      new NextRefused({ refusals: Arr.map(refused.reasons, refusalTag) }),
  })

/**
 * Each candidate judged: a command with {@link nextVerdict} over the
 * checks `checksOf` builds for it, the line with no incomplete attempt as
 * it is, never judged.
 */
export const judgedLines = (
  candidates: ReadonlyArray<NextCandidate>,
  state: SessionState,
  checksOf: (command: SessionCommand) => CommandChecks,
): ReadonlyArray<NextLine> =>
  Arr.map(candidates, (candidate): NextLine =>
    Schema.is(NoIncompleteAttempt)(candidate)
      ? candidate
      : new JudgedCommand({
          command: candidate,
          verdict: nextVerdict(candidate, state, checksOf(candidate)),
          scheduled: scheduledFor(candidate, state),
          editor: editorFor(candidate, state),
        }),
  )

/** `next`'s schedule; see next-schedule.ts. */
export { editorFor, gateOwedBy, scheduledFor } from "./next-schedule.ts"

/**
 * The awaited review (owner ruling 4): the review whose correction
 * `state` awaits, else the last review on the current line of `line`;
 * none when neither is there.
 */
export const awaitedReviewOf = (
  state: SessionState,
  line: Option.Option<SessionLine>,
): Option.Option<OpId> =>
  Schema.is(AwaitingHandoff)(state) && awaitsCorrection(state)
    ? Option.some(state.opId)
    : Option.flatMap(line, lastReviewOnLine)

/**
 * Review `reviewOpId` with every finding it recorded in `session`, in the
 * reviewer's order, each with its qualified id, severity and whether it is
 * overruled; no findings when it recorded none.
 */
export const awaitedReview = (
  session: OpenSession,
  reviewOpId: OpId,
): AwaitedReview => ({
  opId: reviewOpId,
  findings: Arr.map(
    Option.getOrElse(recordedFindings(session, reviewOpId), () => Arr.empty()),
    (finding): AwaitedFinding => ({
      qualifiedId: qualifiedFindingId(reviewOpId, finding.id),
      severity: finding.severity,
      overruled: isOverruled(session, reviewOpId, finding.id),
    }),
  ),
})

/**
 * The last attempt on the current line (owner ruling 4): the attempt at
 * the line's position, with its role, outcome and whether the outcome is
 * usable; none at the open.
 */
export const lastAttemptOnLine = (
  line: SessionLine,
): Option.Option<LastAttempt> =>
  Option.flatMap(
    Option.flatMap(Arr.last(currentLine(line)), (opId) =>
      attemptOf(line, opId),
    ),
    (attempt) =>
      Option.map(attempt.outcome, (outcome) => ({
        role: attempt.role,
        opId: attempt.opId,
        outcome,
        usable: usable(attempt.role, outcome),
      })),
  )

/**
 * The open session's rounds (owner ruling 4): the corrections counted,
 * the limit with its grants ({@link correctionLimit}) and what remains,
 * never below 0.
 */
export const nextRounds = (session: OpenSession): NextRounds => {
  const limit = correctionLimit(session)
  return {
    used: session.corrections,
    limit,
    remaining: Num.max(0, limit - session.corrections),
  }
}

/**
 * The name of the session state `state`: its member's identifier, which is its
 * tag.
 */
export const stateName = (state: SessionState): string =>
  memberName(SessionState.members, state)

/**
 * The name of one refusal reason: its member's identifier, which is its tag.
 */
export const refusalTag = (refusal: Refusal): string =>
  memberName(Refusal.members, refusal)
