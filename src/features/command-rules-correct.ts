// `correct`'s state (dogfood-34 rulings 1, 3 and 4): it runs after a review
// that asked for changes, as before, and after a review its reviewer
// stopped with findings, judged from the fact Program read of that
// review's handoff (`CommandChecks.stoppedReview`). An unusable review
// with no marker is `WrongState`, as before; one with the marker and no
// finding is `NoFindingsToCorrect`; with no fact (the handoff missing or
// not at its digest) the state rule judges nothing, so the handoff rule's
// `ReportsNotIntact` is the only reason (task review F2). Program reads
// the fact before `correct`'s log phase and gives it to that phase as
// well, so an early refusal after an unusable review with no marker still
// holds `WrongState`, as in 0.3.3 (F3 of review mxgu14uj-is0agc); no fact
// never stands for a fact not yet read. Every other state is `WrongState`,
// as before.
import { Array as Arr, Match, Option } from "effect"
import type { AwaitingHandoff, SessionState } from "../domain/session-state.ts"
import { type Refusal, WrongState } from "./command-refusals.ts"
import {
  NoFindingsToCorrect,
  noFindingsToCorrectNext,
} from "./command-refusals-stopped.ts"
import type { CommandChecks, Rule } from "./command-checks.ts"
import { onCurrentTree } from "./command-rules-drift.ts"
import {
  awaitsCorrection,
  awaitsCorrectionAfterStop,
  unusableReviewAwaited,
} from "./session-phases.ts"
import type { StoppedReviewFact } from "./stopped-review-fact.ts"

/**
 * Whether `correct` may run in `state` by its state alone, given `checks`:
 * a review that asked for changes awaits its correction, or a review its
 * reviewer stopped with findings does.
 */
export const correctionAwaited = (
  state: SessionState,
  checks: CommandChecks,
): boolean =>
  awaitsCorrection(state) ||
  awaitsCorrectionAfterStop(state, checks.stoppedReview)

/**
 * `correct`'s state rule (see the module comment): nothing where
 * {@link correctionAwaited} holds; after an unusable review, the reason
 * its fact gives; `WrongState` everywhere else.
 */
export const correctState: Rule = (state, checks) =>
  correctionAwaited(state, checks)
    ? Arr.empty()
    : Option.match(unusableReviewAwaited(state), {
        onNone: () => [new WrongState({ state })],
        onSome: (awaiting) => stopRefusals(awaiting, checks.stoppedReview),
      })

/**
 * The drift rule judged only where {@link correctionAwaited} holds, as
 * `inState` judges it for the other launches (dogfood-34 ruling 3). After
 * a stopped review the current tree is not defined, so it judges nothing
 * there; `onAcceptedTree` holds the snapshot to the stopped review's tree
 * (task review F1).
 */
export const correctOnCurrentTree: Rule = (state, checks) =>
  correctionAwaited(state, checks) ? onCurrentTree(state, checks) : Arr.empty()

/**
 * Why the unusable review `awaiting` refuses `correct`, from `stopped`:
 * none with no fact; `WrongState` when its reviewer did not stop it;
 * `NoFindingsToCorrect` when it stopped with no finding.
 */
const stopRefusals = (
  awaiting: AwaitingHandoff,
  stopped: Option.Option<StoppedReviewFact>,
): ReadonlyArray<Refusal> =>
  Option.match(stopped, {
    onNone: () => Arr.empty(),
    onSome: (fact) =>
      Match.valueTags(fact, {
        NotStoppedReview: () => [new WrongState({ state: awaiting })],
        StoppedWithFindings: () => Arr.empty(),
        StoppedWithoutFindings: (without) => [
          noFindingsFor(awaiting, without.recovery),
        ],
      }),
  })

/** The refusal of a stop without findings, naming the awaited review. */
const noFindingsFor = (awaiting: AwaitingHandoff, recovery: string): Refusal =>
  new NoFindingsToCorrect({
    review: awaiting.opId,
    next: noFindingsToCorrectNext(recovery),
  })
