// Hand-built logs of settling changes (dogfood-56, facts 5 to 7, 9 and
// 11), as the commands append them: a session opened under the default
// policy on the open tree, its implementation ending on E1, reviews handed
// a tree given here, corrections, changes and back-ups. Attempt n has
// opId op-n and change k op-c<k>, as the other fixtures name them.
import { Array as Arr, Option, Schema, Struct } from "effect"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"
import { defaultPolicy } from "../../src/domain/client-policy.ts"
import {
  ChangeRecorded,
  FindingSettled,
  FindingsRecorded,
} from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Crashed,
  type StepOutcome,
  Success,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  SettlementAwaiting,
  SettlementInForce,
  type SettlementState,
} from "../../src/domain/settlement-events.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { settlementsIn } from "../../src/features/settlement-awaited.ts"
import { changeOpId, changeTree, loggedChange } from "./line-changes.ts"
import { handedOffBatchI, keptAtEnd } from "./line-kept-trees.ts"
import { endTree, keptAtOpen, keptAtStart, openTree } from "./line-requests.ts"
import { policyRecorded } from "./policy-fixtures.ts"
import { finding } from "./rulings-fixtures.ts"
import {
  finished,
  intended,
  launched,
  opened,
  opId,
  reported,
  sessionId,
} from "./session-fixtures.ts"

/** The trees the cases name: the open tree, E1, and changes' trees. */
export const trees = {
  open: openTree,
  e1: endTree(1),
  a: changeTree(11),
  b: changeTree(12),
  d: changeTree(13),
  x: changeTree(14),
}

/** The session opened under the default policy, its implementation done. */
export const implemented: ReadonlyArray<ProjectEvent> = [
  opened(),
  policyRecorded(defaultPolicy),
  keptAtOpen,
  intended(1, Roles.Implementer),
  launched(1),
  finished(1, new Success()),
  reported(1, Roles.Implementer),
  keptAtEnd(1, trees.e1),
]

/**
 * Review n of attempt `from`, handed `tree`, finished with `outcome`; a
 * usable one records `ids` (F1 by default for a request for changes).
 */
export const reviewOn = (
  n: number,
  from: number,
  tree: Revision,
  outcome: StepOutcome = new ChangesRequested(),
  ids: ReadonlyArray<string> = ["F1"],
): ReadonlyArray<ProjectEvent> =>
  reviewEnding(n, from, tree, Option.some(tree), outcome, ids)

/**
 * Review n as `reviewOn` gives it, its end kept on `end`, or not kept
 * when `end` is none (coordinator ruling A).
 */
export const reviewEnding = (
  n: number,
  from: number,
  tree: Revision,
  end: Option.Option<Revision>,
  outcome: StepOutcome = new ChangesRequested(),
  ids: ReadonlyArray<string> = ["F1"],
): ReadonlyArray<ProjectEvent> => [
  ...reviewRunning(n, from, tree),
  launched(n),
  finished(n, outcome),
  reported(n, Roles.Reviewer),
  ...(Schema.is(Crashed)(outcome)
    ? []
    : [filedRecorded(n, Schema.is(Success)(outcome) ? [] : ids)]),
  ...Option.match(end, {
    onNone: () => [],
    onSome: (kept) => [keptAtEnd(n, kept)],
  }),
]

/** The file every finding of the cases names, and its line. */
export const fixedPath = "src/fixed.ts"

/** Review n's `FindingsRecorded` of `ids`, each naming line 3 of the file. */
export const filedRecorded = (n: number, ids: ReadonlyArray<string>) =>
  new FindingsRecorded({
    sessionId,
    reviewOpId: opId(n),
    findings: ids.map((id) => ({
      ...finding(id),
      file: Option.some(`${fixedPath}:3`),
    })),
  })

/**
 * Review n launched on `tree` and still running: its batch I, ending with
 * its start kept on `tree`, as `review` appends it.
 */
export const reviewRunning = (n: number, from: number, tree: Revision) => [
  ...handedOffBatchI(
    n,
    Roles.Reviewer,
    from,
    intended(n, Roles.Reviewer),
    tree,
  ),
  keptAtStart(n, tree),
]

/**
 * Correction n of review `from` on `tree`, running: its batch I, ending
 * with its start kept on `tree`, as `correct` appends it.
 */
export const correctionRunning = (n: number, from: number, tree: Revision) => [
  ...handedOffBatchI(
    n,
    Roles.Corrector,
    from,
    intended(n, Roles.Corrector),
    tree,
  ),
  keptAtStart(n, tree),
]

/**
 * Correction n of review `from` on `tree`, ended with `outcome`, its end
 * kept on `end` (En by default).
 */
export const correctionOn = (
  n: number,
  from: number,
  tree: Revision,
  outcome: StepOutcome = new Success(),
  end: Revision = endTree(n),
): ReadonlyArray<ProjectEvent> => [
  ...correctionRunning(n, from, tree),
  launched(n),
  finished(n, outcome),
  reported(n, Roles.Corrector),
  keptAtEnd(n, end),
]

/**
 * Change k from `from` to `to`, settling finding `findingId` of review n:
 * it modifies {@link fixedPath}, the file the finding names, so ruling 7
 * accepts it (review my7pzfyl-g3mm42 F2).
 */
export const settlingChange = (
  k: number,
  from: Revision,
  to: Revision,
  n: number,
  findingId = "F1",
): ReadonlyArray<ProjectEvent> => [
  ...loggedChange(k, from, to).map((event) =>
    Schema.is(ChangeRecorded)(event)
      ? new ChangeRecorded({
          ...Struct.omit(event, ["_tag"]),
          paths: [{ path: fixedPath, status: PathChangeStatuses.Modified }],
        })
      : event,
  ),
  settledBy(k, n, findingId),
]

/** The settlement of finding `findingId` of review n by change k. */
export const settledBy = (k: number, n: number, findingId = "F1") =>
  new FindingSettled({
    sessionId,
    reviewOpId: opId(n),
    findingId,
    changeOpId: changeOpId(k),
    evidence: "The change fixes it.",
    summary: `The summary of ${findingId}.`,
  })

/** Review 2 raised F1 on E1. */
export const raised = [...implemented, ...reviewOn(2, 1, trees.e1)]

/** Then change 1 settles F1 from E1 to B. */
export const settling = [...raised, ...settlingChange(1, trees.e1, trees.b, 2)]

/** A crash, an unusable outcome for every role. */
export const crashed = new Crashed({ signal: "SIGKILL" })

/** Each settlement's state after `events`, in log order, as its tag. */
export const statesAfter = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<string> =>
  Arr.map(settlementsOf(events), (shown) => stateText(shown.state))

/** The settlements after `events`. */
export const settlementsOf = (events: ReadonlyArray<ProjectEvent>) =>
  Option.match(openSessionOf(foldSession(events).state), {
    onNone: () => [],
    onSome: settlementsIn,
  })

/** A state as the cases expect it: its tag, and the review cited. */
const stateText = (state: SettlementState): string =>
  Schema.is(SettlementInForce)(state)
    ? `in force, ${state.reviewOpId}`
    : Schema.is(SettlementAwaiting)(state)
      ? "awaiting"
      : "lapsed"
