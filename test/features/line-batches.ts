// Shared batches of events for the session-line tests: launches, reviews with
// findings, ended attempts and hand-offs.
import { type Role, Roles } from "../../src/domain/roles.ts"
import {
  Intended,
  HoldCreated,
  Waived,
  SnapshotTaken,
  ReviewChecked,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import {
  opId,
  base,
  grantId,
  sessionId,
  approved,
  intended,
  launched,
  finished,
  reported,
  endedByOwner,
} from "./session-fixtures.ts"
import { TrancheId, LedgerSeq, Revision } from "../../src/domain/ids.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Option, Schema } from "effect"
import { Quota } from "../../src/domain/holds.ts"
import {
  type StepOutcome,
  ChangesRequested,
} from "../../src/domain/outcomes.ts"
import { usable } from "../../src/features/step-outcome.ts"
import { recorded } from "./rulings-fixtures.ts"
import {
  batchI,
  brief,
  handedOffBatchI,
  reviewWaiver,
  roundOf,
} from "./line-kept-trees.ts"
import { keptAtStart, reviewTree } from "./line-requests.ts"

/**
 * Attempt n's `Intended` in `role` with `counted` corrections counted
 * before it: its round by {@link roundOf}, and, for a review, the waiver
 * batch W armed ({@link reviewWaiver}); none for the other roles.
 */
export const launchIntent = (n: number, role: Role, counted: number) =>
  new Intended({
    opId: opId(n),
    tranche: TrancheId.make("t-1"),
    step: { role, round: roundOf(role, counted) },
    baseRevision: base,
    grantId: grantId(n),
    client: role === Roles.Reviewer ? Clients.Codex : Clients.Claude,
    waiverId:
      role === Roles.Reviewer ? Option.some(reviewWaiver(n)) : Option.none(),
  })

/**
 * Batches Q and W before review n's batch I: the Codex policy refuses a
 * review without a waiver, so pacing appends a quota hold of Codex and
 * `--waive` the `Waived` that releases it (`src/program/attempt-admission.ts`).
 */
const reviewAdmission = (n: number): ReadonlyArray<ProjectEvent> => [
  new HoldCreated({
    hold: new Quota({
      provider: Clients.Codex,
      windows: [],
      heldMono: Option.none(),
      ledgerSeq: LedgerSeq.make(n),
    }),
  }),
  new Waived({ provider: Clients.Codex, waiverId: reviewWaiver(n) }),
]

/**
 * Attempt n in `role`, launched while attempt `from` awaits its handoff
 * with `counted` corrections counted and `tree` in the work tree, up to its
 * batch I, as production appends it: a review's batches Q and W, then batch
 * I with the attempt's round and waiver ({@link launchIntent}), a review
 * snapshotting `tree` and a correction checked on it, and last the start
 * kept on `tree`.
 */
export const admittedLaunch = (
  n: number,
  role: Role,
  from: Option.Option<number>,
  counted: number,
  tree: Revision,
): ReadonlyArray<ProjectEvent> => {
  const intent = launchIntent(n, role, counted)
  return [
    ...(role === Roles.Reviewer ? reviewAdmission(n) : []),
    ...Option.match(from, {
      onNone: () => [intent, brief(n)],
      onSome: (m) => handedOffBatchI(n, role, m, intent, tree),
    }),
    keptAtStart(n, tree),
  ]
}

/**
 * Batch I of review n run again after an overrule of review `from`, as
 * `review` appends it then (`src/program/review.ts`): the snapshot must
 * equal the reviewed tree, so its snapshot, check and handoff all carry
 * review `from`'s tree, and so does its kept start.
 */
export const reReviewBatchI = (
  n: number,
  from: number,
): ReadonlyArray<ProjectEvent> => [
  new SnapshotTaken({ sessionId, forOpId: opId(from), tree: reviewTree(from) }),
  new ReviewChecked({
    sessionId,
    reviewOpId: opId(from),
    reviewedTree: reviewTree(from),
    currentTree: reviewTree(from),
  }),
  approved(from, Roles.Reviewer, reviewTree(from)),
  intended(n, Roles.Reviewer),
  brief(n),
  keptAtStart(n, reviewTree(from)),
]

/** The finding a review asking for changes records. */
export const askedFinding = "F1"

/**
 * Batch F's `FindingsRecorded` of review n, as `review` appends it for a
 * usable outcome: no findings for `Success`, {@link askedFinding} for
 * `ChangesRequested`; none for any other role or outcome.
 */
export const findingsOf = (
  n: number,
  role: Role,
  outcome: StepOutcome,
): ReadonlyArray<ProjectEvent> =>
  role === Roles.Reviewer && usable(role, outcome)
    ? [recorded(n, Schema.is(ChangesRequested)(outcome) ? [askedFinding] : [])]
    : []

/**
 * Attempt n's end: batch L, then batch F with `outcome` and, for a usable
 * review, its findings.
 */
export const ended = (
  n: number,
  role: Role,
  outcome: StepOutcome,
): ReadonlyArray<ProjectEvent> => [
  launched(n),
  finished(n, outcome),
  reported(n, role),
  ...findingsOf(n, role, outcome),
]

/** Attempt n left incomplete: batch L, then the owner's `step-ended`. */
export const endedByTheOwner = (n: number): ReadonlyArray<ProjectEvent> => [
  launched(n),
  endedByOwner(n),
]

/** Attempt n in `role` from `from`, launched and finished with `outcome`. */
export const attempt = (
  n: number,
  role: Role,
  from: Option.Option<number>,
  outcome: StepOutcome,
) => [...batchI(n, role, from), ...ended(n, role, outcome)]
