// `review [--client <client>] [--scope <scope>] [--reason <text>] [--waive]
// --attest` (plan "Slice A2"; client selection design, "Launch" and "The
// Claude reviewer"; dogfood-23 owner rulings 4 to 11): the chosen client
// reviews the attested candidate after a usable implement or correct, again
// after a review that asked for changes once an overrule or a settlement of
// one of its findings allows it (dogfood-56 ruling 1), or as the gate
// review owed after a passing review. The launch protocol is attempt.ts;
// this file is the reviewer's plan, built from the locked fold. The flags
// choose the client and scope, each the
// schedule's when not given (review-schedule.ts; dogfood-24 owner rulings
// 6 and 13); a departure from it needs `--reason` and a reason needs a
// departure, and `since-last` needs a usable review on the line, each
// judged from the log and the flags before anything is staged (the rules'
// departure refusals, which keep an armed waiver). Its rules are checked
// with the snapshot awaited before anything is staged (dogfood-22 owner
// ruling 6); then the attribute check runs again and the snapshot is taken
// and checked, and it must equal the session's current tree (drift). After
// an edit, and for the gate review owed after a passing review even when an
// overrule also allows a re-review (a settlement alone never allows one
// after a passing review; dogfood-57 ruling 3), batch I is
// [`ClientChosen` (a departure
// only), `SnapshotTaken`, `HandoffApproved`, `Intended`, `ReviewScoped`,
// `LauncherRecorded`, `BriefRecorded`, `SnapshotKept(KeptAtStart)`], the
// start tree being that snapshot (dogfood-8). A review run again after a
// review that asked for changes once one of its findings is overruled
// (v0.2.0 design, "Closing after overrules"), or since dogfood-56 has a
// settlement that awaits a review (ruling 1), with a gate standing or not
// yet owed, needs the snapshot in the accepted set, as for `correct`, and
// batch I holds `ReviewChecked` after `SnapshotTaken`, with the changes
// logged since the review when the trees differ (dogfood-25 rulings 1-3).
// The brief holds the recorded task, the session's owner rulings, the tree,
// the base revision, the changed paths from `git diff-tree` through the
// pinned runner, for `since-last` the section "Since the last review"
// (review-since.ts), the changes logged since the last review with their
// patches (change-patches.ts), the last implementer's or corrector's handoff
// and the coverage statement, and, when that attempt's kept launch file
// exists, the sentence that every test claim in its handoff is unverified
// (dogfood-11 ruling 10). The client's final message is the handoff; its
// findings block decides the outcome, and when it decodes it is published as
// the session's findings draft for the owner to edit. A usable review also
// records its findings in the log: batch F holds `FindingsRecorded` after
// `ReportRecorded`, then, for Codex, the review's rollout event
// (review-rollout.ts), and then, as for every role, the end tree it found,
// `SnapshotKept(KeptAtEnd)`, when its fresh snapshot was kept. What differs
// by client (the pin check, the home or settings, the argv, the
// environment, the handoff and the decoding) is review-clients.ts.
import { Array as Arr, Effect, Option, Ref, Result } from "effect"
import { FindingsRecorded } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { Roles } from "../domain/roles.ts"
import type { OpId } from "../domain/ids.ts"
import type { StdoutLine } from "../domain/process.ts"
import { Review } from "../domain/session.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import { reviewChoiceOf } from "../features/command-rules-gate.ts"
import { usable } from "../features/step-outcome.ts"
import { runAttemptFor } from "./attempt.ts"
import {
  type FinishedInput,
  type LaunchPlan,
  nothingRead,
  type PrepareInput,
} from "./launch-plan.ts"
import { withBriefsIntact } from "./brief-files.ts"
import { handoffFacts, takeSnapshot } from "./handoff-facts.ts"
import type { SessionContext } from "./session-context.ts"
import { publishDraft, findingsOfMessage } from "./review-findings.ts"
import { prepared, type ReviewLaunch } from "./review-prepared.ts"
import { type CheckedCopy, sinceLastCopyChecked } from "./review-since-copy.ts"
import type { ReviewScope } from "../domain/review-scope.ts"
import { type Reviewer, reviewerFor } from "./review-clients.ts"
import type { ReviewFailure, ReviewOptions } from "./review-options.ts"

/** The owner's options and a review's failures; see review-options.ts. */
export type { ReviewFailure, ReviewOptions } from "./review-options.ts"

/**
 * Runs `review` (see attempt.ts for the protocol and its failures). The
 * cell carries a `since-last` review's findings copy from the observe step,
 * which reads and verifies it before the snapshot, to the brief, so the copy
 * is read once (correction 2, finding F2).
 */
export const review = (context: SessionContext, options: ReviewOptions) =>
  Effect.flatMap(Ref.make(Option.none<CheckedCopy>()), (checkedCopy) =>
    runAttemptFor(context, (fold) =>
      reviewPlan(context, options, checkedCopy, fold),
    ),
  )

/**
 * The reviewer's launch plan for the client the flags choose over the
 * schedule the session's recorded policy gives, both resolved from `fold`,
 * which the launch reads under the lock (dogfood-24 owner ruling 13).
 */
const reviewPlan = (
  context: SessionContext,
  options: ReviewOptions,
  checkedCopy: Ref.Ref<Option.Option<CheckedCopy>>,
  fold: SessionFold,
): LaunchPlan<ReviewFailure> => {
  const command = Option.getOrElse(
    Option.fromNullishOr(options.command),
    () => new Review(),
  )
  const choice = reviewChoiceOf(command, fold.state)
  const reviewer = reviewerFor(context, choice.chosen.client)
  const launch = { command, choice, searchWithRg: reviewer.searchWithRg }
  const scope = choice.chosen.scope
  return {
    command,
    role: Roles.Reviewer,
    provider: choice.chosen.client,
    waive: options.waive,
    attest: options.attest,
    readBefore: () => nothingRead,
    observe: observedBefore(context, options, reviewer, { scope, checkedCopy }),
    snapshot: (session) => takeSnapshot(context, session),
    prepare: (input) =>
      reviewerPrepared(context, reviewer, input, { launch, checkedCopy }),
    ...clientRun(context, reviewer),
  }
}

/**
 * The reviewer's own preparation, then the review's, which takes the
 * reviewer's post-admission step: Codex's temporary directory (dogfood-33
 * ruling 2), nothing for Claude.
 */
const reviewerPrepared = (
  context: SessionContext,
  reviewer: Reviewer,
  input: PrepareInput,
  copied: {
    readonly launch: Omit<ReviewLaunch, "checkedCopy">
    readonly checkedCopy: Ref.Ref<Option.Option<CheckedCopy>>
  },
) =>
  Effect.flatMap(reviewer.prepare(input.session), (admitted) =>
    Effect.map(
      preparedWithCopy(context, input, copied.launch, copied.checkedCopy),
      (prepared) => ({ ...prepared, admitted }),
    ),
  )

/**
 * The review's preparation with the findings copy the observe step left
 * in `checkedCopy`.
 */
const preparedWithCopy = (
  context: SessionContext,
  input: PrepareInput,
  launch: Omit<ReviewLaunch, "checkedCopy">,
  checkedCopy: Ref.Ref<Option.Option<CheckedCopy>>,
) =>
  Effect.flatMap(Ref.get(checkedCopy), (copy) =>
    prepared(context, input, { ...launch, checkedCopy: copy }),
  )

/**
 * A review's scope and the cell its observe step leaves the verified
 * findings copy in.
 */
interface ScopedObservation {
  readonly scope: ReviewScope
  readonly checkedCopy: Ref.Ref<Option.Option<CheckedCopy>>
}

/**
 * The plan's client run and output: the reviewer's argv, environment,
 * handoff and stream, the findings block of its final message, the draft
 * and `FindingsRecorded`, then the reviewer's events after the exit.
 */
const clientRun = (context: SessionContext, reviewer: Reviewer) => ({
  argv: reviewer.argv,
  environment: reviewer.environment,
  handoff: reviewer.handoff,
  decode: (
    lines: ReadonlyArray<StdoutLine>,
    handoff: Option.Option<string>,
  ) => ({
    client: reviewer.decoded(lines),
    findings: findingsOfMessage(handoff),
  }),
  afterHandoff: (session: OpenSession, opId: OpId, handoff: string) =>
    publishDraft(context, session, opId, handoff),
  finishedExtras: findingsRecorded,
  afterExit: reviewer.afterExit,
})

/**
 * What a review observes before the rules: the client's pin check (Codex's
 * verified pin), for `since-last` the findings copy the last correction
 * received, read and verified before the snapshot (dogfood-23 owner ruling
 * 18) and left in the cell for the brief, the briefs on record intact, and
 * the handoff's facts read with the snapshot awaited (dogfood-22 owner
 * ruling 6).
 */
const observedBefore =
  (
    context: SessionContext,
    options: ReviewOptions,
    reviewer: Reviewer,
    observation: ScopedObservation,
  ) =>
  (fold: SessionFold, events: ReadonlyArray<ProjectEvent>) =>
    Effect.andThen(
      Effect.andThen(
        reviewer.verified,
        Effect.flatMap(
          sinceLastCopyChecked(context, observation.scope, fold, events),
          (copy) => Ref.set(observation.checkedCopy, copy),
        ),
      ),
      withBriefsIntact(
        context,
        fold.state,
      )(handoffFacts(context, fold.state, options.attest)),
    )

/**
 * Batch F's `FindingsRecorded` for a review (v0.2.0 design, "Commands and
 * events"): the decoded findings, in the reviewer's order, when the
 * outcome is usable (`Success`, with an empty list, or
 * `ChangesRequested`) and the findings block decoded; nothing otherwise,
 * so a crashed or unclassified review records none even when its final
 * message holds a valid block. The same for either client.
 */
const findingsRecorded = (input: FinishedInput): ReadonlyArray<ProjectEvent> =>
  usable(Roles.Reviewer, input.outcome)
    ? Option.toArray(
        Option.map(
          Option.flatMap(input.decoded.findings, Result.getSuccess),
          (findings) =>
            new FindingsRecorded({
              sessionId: input.session.opened.sessionId,
              reviewOpId: input.opId,
              findings,
            }),
        ),
      )
    : Arr.empty()
