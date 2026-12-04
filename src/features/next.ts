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
import { qualifiedFindingId } from "../domain/findings.ts"
import { BackUpRequested } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import { memberName } from "../domain/member-name.ts"
import { copyableArgument } from "../domain/printable.ts"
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
  placeholderFindingId,
} from "../domain/next.ts"
import { Roles } from "../domain/roles.ts"
import {
  AddRuling,
  AddTaskRuling,
  BackUp,
  type BackUpTarget,
  BackUpToOpen,
  CloseKinds,
  Correct,
  GrantRounds,
  Implement,
  Overrule,
  Reject,
  Retry,
  Review,
  type SessionCommand,
  SessionClose,
  StepEnded,
  TaskReview,
} from "../domain/session.ts"
import {
  AwaitingHandoff,
  type OpenSession,
  SessionState,
} from "../domain/session-state.ts"
import {
  allowed,
  type CommandChecks,
  correctionLimit,
  Refusal,
} from "./command-rules.ts"
import { isOverruled, recordedFindings } from "./rulings.ts"
import { attemptOf, currentLine, type SessionLine } from "./session-line.ts"
import {
  awaitsCorrection,
  incompleteOf,
  openSessionOf,
} from "./session-phases.ts"
import { usable } from "./step-outcome.ts"

/** The rounds `next` judges `rounds grant` with (owner ruling 3). */
const grantedForVerdict = 1

/**
 * One command `next` lists: a command to judge, or the `step-ended` line
 * with no incomplete attempt, which is not judged.
 */
export type NextCandidate = SessionCommand | NoIncompleteAttempt

/**
 * The commands `next` lists in `state`, in order (dogfood-14 owner ruling
 * 3): `task review`, which comes before a session's first step
 * (dogfood-17 owner ruling 6); `task ruling add` (dogfood-18 owner ruling
 * 8); `implement`, `review`, `correct`, `reject`; `step-ended` once per
 * incomplete attempt with its grant, or the line saying there is none;
 * `session close` once per close kind; `ruling add` with no
 * `--supersedes`; `overrule` of `overruleTarget`; `rounds grant 1`;
 * `retry`; and `back-up`: under a held back-up its held target and
 * `keepCount`, otherwise each of the session's back-up targets (the open
 * first) with `keepCount` false, or the open alone with no session.
 * `awaited` is the awaited review's op, if any (see {@link awaitedReviewOf}).
 */
export const nextCandidates = (
  state: SessionState,
  awaited: Option.Option<OpId>,
): ReadonlyArray<NextCandidate> => [
  new TaskReview(),
  new AddTaskRuling(),
  new Implement(),
  new Review(),
  new Correct(),
  new Reject(),
  ...stepEndedCandidates(state),
  ...Arr.map(Record.values(CloseKinds), (how) => new SessionClose({ how })),
  new AddRuling({ supersedes: Option.none() }),
  overruleTarget(state, awaited),
  new GrantRounds({ count: grantedForVerdict }),
  new Retry(),
  ...backUpCandidates(state),
]

/**
 * The verdict of `command` in `state` with `checks`: exactly
 * `allowed(command, state, checks)` (owner ruling 2), shown as allowed,
 * allowed with `--waive` when it runs only through the waiver step, or
 * refused with the tags of its reasons in the rules' order.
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
        }),
  )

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
    Option.getOrElse(recordedFindings(session, reviewOpId), () => []),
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

/** The name of the session state `state`: its member's identifier, which is its tag. */
export const stateName = (state: SessionState): string =>
  memberName(SessionState.members, state)

/** The name of one refusal reason: its member's identifier, which is its tag. */
export const refusalTag = (refusal: Refusal): string =>
  memberName(Refusal.members, refusal)

/** The last review on the current line of `line`, if any. */
const lastReviewOnLine = (line: SessionLine): Option.Option<OpId> =>
  Arr.findLast(currentLine(line), (opId) =>
    Option.exists(
      attemptOf(line, opId),
      (attempt) => attempt.role === Roles.Reviewer,
    ),
  )

/** `step-ended` for each incomplete attempt with its grant; the line with none when there is none. */
const stepEndedCandidates = (
  state: SessionState,
): ReadonlyArray<NextCandidate> =>
  Arr.match(incompleteOf(state), {
    onEmpty: (): ReadonlyArray<NextCandidate> => [new NoIncompleteAttempt()],
    onNonEmpty: (incomplete) =>
      Arr.map(
        incomplete,
        (attempt) =>
          new StepEnded({
            opId: attempt.intent.opId,
            grantId: attempt.intent.grantId,
          }),
      ),
  })

/**
 * `overrule` as `next` judges it (owner ruling 3, the owner's rulings R7
 * and R8): of the awaited review's findings whose id is made only of
 * A-Z a-z 0-9 . _ - (`copyableArgument`), the first not overruled, else
 * the first, qualified by the review's op; the literal placeholder
 * `<findingId>`, bare, when no review is awaited or it recorded no such
 * finding. Any other id is never offered as an argument, since a shell,
 * an encoding or the escaped form could turn it into a different id.
 */
const overruleTarget = (
  state: SessionState,
  awaited: Option.Option<OpId>,
): Overrule =>
  Option.getOrElse(
    Option.flatMap(
      Option.product(openSessionOf(state), awaited),
      ([session, reviewOpId]) =>
        Option.map(
          firstFindingId(session, reviewOpId),
          (findingId) =>
            new Overrule({ findingId, reviewOpId: Option.some(reviewOpId) }),
        ),
    ),
    () =>
      new Overrule({
        findingId: placeholderFindingId,
        reviewOpId: Option.none(),
      }),
  )

/**
 * Of review `reviewOpId`'s findings whose id may be offered as an
 * argument, the first not overruled, else the first; none with no such
 * finding.
 */
const firstFindingId = (
  session: OpenSession,
  reviewOpId: OpId,
): Option.Option<string> =>
  Option.flatMap(
    Option.map(recordedFindings(session, reviewOpId), offerable),
    (findings) =>
      Option.orElse(
        Arr.findFirst(
          findings,
          (finding) => !isOverruled(session, reviewOpId, finding.id),
        ),
        () => Arr.head(findings),
      ).pipe(Option.map((finding) => finding.id)),
  )

/** The findings whose id `next` may offer as an `overrule` argument (`copyableArgument`). */
const offerable = <F extends { readonly id: string }>(
  findings: ReadonlyArray<F>,
): ReadonlyArray<F> =>
  Arr.filter(findings, (finding) => copyableArgument(finding.id))

/**
 * `back-up` as `next` judges it (owner ruling 3): the held back-up's
 * target and `keepCount` while one holds the session; otherwise each of
 * the session's back-up targets, the open first, with `keepCount` false;
 * the open alone with no session open.
 */
const backUpCandidates = (state: SessionState): ReadonlyArray<BackUp> =>
  Option.match(openSessionOf(state), {
    onNone: () => [plainBackUp(new BackUpToOpen())],
    onSome: (session) =>
      Option.match(
        Option.filter(
          Option.map(session.heldRestore, (held) => held.request),
          Schema.is(BackUpRequested),
        ),
        {
          onNone: () => Arr.map(session.backUpTargets, plainBackUp),
          onSome: (request) => [
            new BackUp({
              target: request.target,
              keepCount: request.keepCount,
            }),
          ],
        },
      ),
  })

/** A back-up to `target` with `keepCount` false. */
const plainBackUp = (target: BackUpTarget): BackUp =>
  new BackUp({ target, keepCount: false })
