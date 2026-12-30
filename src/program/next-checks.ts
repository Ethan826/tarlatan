// The checks each command's own first check builds, as `next` judges
// them from what `status` read; apart from `next` because only the
// verdicts need them.
import { Array as Arr, Match, Option, Result, Schema } from "effect"
import { legacyPolicy } from "../domain/client-policy.ts"
import { type Client, Clients } from "../domain/clients.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import {
  CloseKinds,
  type Review,
  type SessionCommand,
  SessionClose,
} from "../domain/session.ts"
import { holdRefusals, logRefusals } from "../features/command-rules-restore.ts"
import type { SessionState } from "../domain/session-state.ts"
import { RunCheck, TaskReview, WaiveCheck } from "../domain/session-commands.ts"
import {
  type CheckFactsRead,
  listingReadingOf,
  logCheckFacts,
} from "../features/check-facts.ts"
import type { CommandChecks } from "../features/command-checks.ts"
import {
  policyOf,
  reviewChoiceOf,
  scheduledReviewOf,
} from "../features/review-schedule.ts"
import { keptTargetOf } from "./back-up.ts"
import { presumedChecks } from "./command-start.ts"
import { keptStartOf } from "./retry.ts"
import type { StatusObserved } from "./status-report.ts"

/**
 * What a verdict reads besides the state and the command: what `status` and the
 * integrity reads observed.
 */
export interface Observed {
  readonly status: StatusObserved
  readonly state: SessionState
  readonly reportsIntact: boolean
  readonly taskReviewer: Client
}

/**
 * The checks of `command` as its own first check builds them (dogfood-27
 * owner ruling R9, superseding dogfood-14 owner ruling 2): `presumedChecks`
 * for the command's client with the owner's attestation, the snapshot
 * awaited, which no snapshot rule judges, so
 * `next` takes none and shows no `Drift` or `TreeChanged` (dogfood-22
 * owner ruling 6), and every observation as `status` read it: the
 * worktree check, the HEAD, the client's pin, the holds, the reports and
 * briefs, for `retry` and `back-up` the kept tree the rules read, for
 * `correct` the stopped review's fact (dogfood-34 task review F3), and the
 * check facts (dogfood-27 ruling 3): the configuration's `checks`, the
 * session's checks and waivers in the read status adopted, and for `check`
 * and `check waive` the listing status judged them by. Where the command's
 * log phase refuses it, the presumed checks alone, as the command reports
 * that phase's reasons only (F1 of review mxeyxbs6-gide3w). `close
 * --finished`'s first check reads no HEAD (handoff.ts), so its checks
 * hold none; Program reads HEAD as close does once they pass (dogfood-28
 * owner ruling 4, next-close-head.ts).
 */
export const checksFor = (
  command: SessionCommand,
  observed: Observed,
): CommandChecks => {
  const provider = providerOf(command, observed.state, observed.taskReviewer)
  const { report, head, events } = observed.status
  const presumed = presumedFor(command, observed)
  return logPhaseRefuses(command, observed)
    ? presumed
    : {
        ...presumed,
        worktreeCheckPassed: report.worktree.passed,
        head: Option.filter(head, () => !isFinishedClose(command)),
        pinMatches: report.pinsMatch[provider] === true,
        holds: report.holds,
        reportsIntact: observed.reportsIntact,
        keptStart: keptStartFor(command, events, observed.state),
        keptTarget: keptTargetFor(command, events, observed.state),
      }
}

/**
 * The checks `command`'s log phase judges, as `next` builds them:
 * `presumedChecks` for its client with the owner's attestation and the
 * check facts `status` read, and for `correct` the stopped review's fact,
 * which `correct` reads before its log phase (F3 of review
 * mxgu14uj-is0agc); and the open session's finding ledger as `status`
 * read it, which of these checks only `overrule`'s rule reads (dogfood-55
 * ruling 10). Step 2 of `change --settles` reads the ledger apart from
 * them (dogfood-56 ruling 7), and `next` offers no `--settles`.
 */
const presumedFor = (
  command: SessionCommand,
  observed: Observed,
): CommandChecks => ({
  ...presumedChecks(
    providerOf(command, observed.state, observed.taskReviewer),
    true,
    observedCheckFacts(command, observed),
  ),
  stoppedReview: stoppedReviewFor(command, observed.status),
  ledger: observed.status.report.findingLedger.entries,
})

/**
 * Whether `command`'s log phase (`requireLogPhase`) refuses it on the
 * presumed checks `next` builds from `observed`, for the commands that run
 * that phase before observing anything: `implement`, `correct`, `review`
 * and `close --finished` (F1 of review mxeyxbs6-gide3w); and, for `task
 * review`, whether its hold refuses it (`requireUnheld` on presumed checks,
 * task-review-checks.ts; dogfood-28 ruling 3). Such a command reports that
 * phase's reasons alone, so a moved HEAD, a failing worktree check or a
 * Codex editor's own check that status saw is not among them, and `next`
 * judges it on the presumed checks too (dogfood-27 owner ruling R9;
 * correction 6, F2 of review mxezsfjl-askovh).
 */
export const logPhaseRefuses = (
  command: SessionCommand,
  observed: Observed,
): boolean => {
  const presumed = presumedFor(command, observed)
  const held = Arr.isReadonlyArrayNonEmpty(
    holdRefusals(command, observed.state),
  )
  const fromLog = Arr.isReadonlyArrayNonEmpty(
    logRefusals(command, observed.state, presumed),
  )
  return Schema.is(TaskReview)(command)
    ? held
    : runsLogPhase(command) && (held || fromLog)
}

/**
 * Whether `command` is `close --finished`, whose first check reads no
 * HEAD (handoff.ts).
 */
export const isFinishedClose = (command: SessionCommand): boolean =>
  Schema.is(SessionClose)(command) && command.how === CloseKinds.Finished

/**
 * Whether `command` runs `requireLogPhase` before its observations:
 * `implement`, `correct` and `review` through the launch, `close
 * --finished` through the handoff. The other commands keep their own
 * phases, which `next` judges on what status observed.
 */
const runsLogPhase = (command: SessionCommand): boolean =>
  Match.value(command).pipe(
    Match.tag("Implement", "Correct", "Review", () => true),
    Match.tag("SessionClose", (close) => close.how === CloseKinds.Finished),
    Match.orElse(() => false),
  )

/**
 * The check facts `next` judges `command` with: those of the log and the
 * configuration as `status` read them, with, for `check` and `check
 * waive`, the listing status took (slice F's: only when a check lacks an
 * end), as those commands' own admission reads them.
 */
const observedCheckFacts = (
  command: SessionCommand,
  observed: Observed,
): CheckFactsRead => {
  const { events, checksConfigured, checkListing } = observed.status
  const facts = logCheckFacts(checksConfigured, events, observed.state)
  return Schema.is(RunCheck)(command) || Schema.is(WaiveCheck)(command)
    ? { ...facts, listing: listingReadingOf(events, checkListing) }
    : facts
}

/**
 * The client a command launches in `state`: the session's recorded
 * implementer and corrector for `implement` and `correct` (dogfood-24
 * owner ruling 7); for `review`, the client its flags choose, the
 * schedule's when none is given (dogfood-23 owner ruling 12; dogfood-24
 * owner rulings 6 and 14), so a scheduled Claude review is judged by
 * Claude's pin and hold; the configured task reviewer's for `task review`
 * (dogfood-17 owner ruling 6); Claude for the rest, as `ownerChecks` sets
 * it.
 */
export const providerOf = (
  command: SessionCommand,
  state: SessionState,
  taskReviewer: Client,
): Client =>
  Match.value(command).pipe(
    Match.tag("Implement", () => policyOf(state).implementer),
    Match.tag("Review", chosenClientIn(state)),
    Match.tag("TaskReview", () => taskReviewer),
    Match.tag("Correct", () => policyOf(state).corrector),
    Match.orElse(() => Clients.Claude),
  )

/**
 * The client `review` chooses in `state`: where the schedule names a review
 * (dogfood-24 owner ruling 14), its flag's client, else the scheduled one;
 * where it names none, so the `review` line shows no schedule, its flag's
 * client, else Codex, the client `next` judged every review by before
 * dogfood-24, so a standing Claude gate does not add Claude's pin to the
 * verdict of a review the state refuses anyway.
 */
const chosenClientIn = (state: SessionState) => (review: Review) =>
  Option.match(scheduledReviewOf(state), {
    onNone: () => Option.getOrElse(review.client, () => legacyPolicy.gate),
    onSome: () => reviewChoiceOf(review, state).chosen.client,
  })

/** `retry`'s kept start, as `retry` reads it; none for any other command. */
const keptStartFor = (
  command: SessionCommand,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Match.value(command).pipe(
    Match.tag("Retry", () => keptStartOf(events, state)),
    Match.orElse(() => Option.none()),
  )

/**
 * `correct`'s stopped-review fact, from status's one read of the awaited
 * unusable review's handoff (dogfood-34 task review F3; F2 of review
 * mxgu14uj-is0agc); none when that read failed, which the line's step
 * before the rules names (next-line-steps.ts), and for any other command,
 * whose rules read none.
 */
const stoppedReviewFor = (command: SessionCommand, status: StatusObserved) =>
  Match.value(command).pipe(
    Match.tag("Correct", () =>
      Result.getOrElse(status.stoppedReview, () => Option.none()),
    ),
    Match.orElse(() => Option.none()),
  )

/**
 * `back-up`'s kept target tree, as `back-up` reads it; none for any other
 * command.
 */
const keptTargetFor = (
  command: SessionCommand,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Match.value(command).pipe(
    Match.tag("BackUp", (backUp) => keptTargetOf(events, state, backUp.target)),
    Match.orElse(() => Option.none()),
  )
