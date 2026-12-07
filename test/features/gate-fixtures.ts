// Log events for the gate tests (dogfood-23): reviews by either client and
// of either scope, appended as `review` appends them (a departure's
// `ClientChosen` first, `ReviewScoped` right after `Intended`, owner ruling
// 17), their ends with or without a findings block, corrections, changes,
// back-ups and retries. Attempt n has opId op-n, as in session-fixtures.ts.
import { Array as Arr, Option, Schema } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import {
  ClientChosen,
  Intended,
  ReviewScoped,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import { GrantId, type Revision, TrancheId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  type StepOutcome,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  type ReviewScope,
  ReviewScopes,
} from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { usable } from "../../src/features/step-outcome.ts"
import { brief } from "./line-kept-trees.ts"
import { reviewTree } from "./line-requests.ts"
import { recorded } from "./rulings-fixtures.ts"
import {
  approved,
  base,
  finished,
  launched,
  opId,
  reported,
  sessionId,
} from "./session-fixtures.ts"

/** A review's client and scope. */
export interface ReviewBy {
  readonly client: Client
  readonly scope: ReviewScope
}

/** Codex on the whole tree: the legacy schedule, so never a departure. */
export const codexWhole: ReviewBy = {
  client: Clients.Codex,
  scope: ReviewScopes.Whole,
}

/** Claude on the changes since the last review: a departure. */
export const claudeSince: ReviewBy = {
  client: Clients.Claude,
  scope: ReviewScopes.SinceLast,
}

/** Claude on the whole tree: a departure, and no gate. */
export const claudeWhole: ReviewBy = {
  client: Clients.Claude,
  scope: ReviewScopes.Whole,
}

/** Codex on the changes since the last review: a departure, and no gate. */
export const codexSince: ReviewBy = {
  client: Clients.Codex,
  scope: ReviewScopes.SinceLast,
}

/** Whether `by` departs from the legacy schedule, Codex whole. */
export const isDeparture = (by: ReviewBy): boolean =>
  by.client !== Clients.Codex || by.scope !== ReviewScopes.Whole

/** Review n's `Intended`, by `by`'s client. */
export const reviewIntent = (n: number, by: ReviewBy) =>
  new Intended({
    opId: opId(n),
    tranche: TrancheId.make("t-1"),
    step: { role: Roles.Reviewer, round: 0 },
    baseRevision: base,
    grantId: GrantId.make(`g-${String(n)}`),
    client: by.client,
    waiverId: Option.none(),
  })

/** The departure of review n to `by`, with a reason. */
export const chosenFor = (n: number, by: ReviewBy) =>
  new ClientChosen({
    sessionId,
    opId: opId(n),
    scheduled: {
      client: Clients.Codex,
      scope: Option.some(ReviewScopes.Whole),
    },
    chosen: { client: by.client, scope: Option.some(by.scope) },
    reason: "Codex is near its window's end",
  })

/** Review n's scope, since `since` when it is since-last. */
export const scopedFor = (n: number, by: ReviewBy, since: Revision) =>
  new ReviewScoped({
    sessionId,
    opId: opId(n),
    scope: by.scope,
    sinceTree:
      by.scope === ReviewScopes.SinceLast ? Option.some(since) : Option.none(),
  })

/**
 * Batch I of review n by `by`, handed attempt m's result on `tree`, as
 * `review` appends it: `ClientChosen` first on a departure, then the
 * snapshot, the handoff, `Intended`, `ReviewScoped` (since `since`) and
 * the brief.
 */
export const reviewBatchI = (
  n: number,
  m: number,
  by: ReviewBy,
  tree: Revision = reviewTree(n),
  since: Revision = reviewTree(m),
): ReadonlyArray<ProjectEvent> => [
  ...(isDeparture(by) ? [chosenFor(n, by)] : []),
  new SnapshotTaken({ sessionId, forOpId: opId(m), tree }),
  approved(m, Roles.Reviewer, tree),
  reviewIntent(n, by),
  scopedFor(n, by, since),
  brief(n),
]

/**
 * Review n's end with `outcome`; a usable review records `ids` as its
 * findings, and a request for changes with `ids` none records no findings
 * block at all.
 */
export const reviewEnd = (
  n: number,
  outcome: StepOutcome,
  ids: Option.Option<ReadonlyArray<string>> = Option.some([]),
): ReadonlyArray<ProjectEvent> => [
  launched(n),
  finished(n, outcome),
  reported(n, Roles.Reviewer),
  ...(usable(Roles.Reviewer, outcome)
    ? Arr.map(Option.toArray(ids), (found) => recorded(n, found))
    : []),
]

/** One finding asked: a request for changes with finding F1. */
export const askedF1 = (n: number) =>
  reviewEnd(n, new ChangesRequested(), Option.some(["F1"]))

/** Whether an event is a departure. */
export const isChosen = Schema.is(ClientChosen)
