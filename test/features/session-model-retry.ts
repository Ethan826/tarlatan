// The session model's retry step: the launches and endings of a retry, the
// weight of a restore ending, and the retry and back-up requests.
import { type Role, Roles } from "../../src/domain/roles.ts"
import { Array as Arr, Option } from "effect"
import { admittedLaunch, endedByTheOwner, ended } from "./line-batches.ts"
import { attemptEndTree, keptAtEnd } from "./line-kept-trees.ts"
import {
  stepRetried,
  retryIncomplete,
  retryUnverified,
} from "./line-requests.ts"
import type { HeldResult } from "../../src/domain/session-state.ts"
import { RetryRequested, BackUpRequested } from "../../src/domain/events.ts"
import { opId, sessionId } from "./session-fixtures.ts"
import {
  type Model,
  type ModelAttempt,
  Weights,
  changed,
  attemptN,
} from "./session-model-state.ts"
import { type Ending, keptStartIn, logged } from "./session-model-launch.ts"

/**
 * Launches attempt n in `role` from the position, on the work tree's tree:
 * its parent is the position, a correction is counted at once, and a
 * review hands the model the work tree's tree as the reviewed one. Its
 * `Intended` records the round from the model's own count of corrections
 * before it, and a review is admitted only with a waiver, so its batches Q
 * and W come first and its `Intended` names the waiver (owner finding F2;
 * {@link admittedLaunch}). Batch I ends with its start kept on the work
 * tree's tree. Then it finishes, batch F ending with its end kept on the
 * tree it leaves (a review, read-only, leaves the tree it was handed;
 * owner finding F3), moving the position to it and that tree into the work
 * tree, or is ended by the owner.
 */
export const launch = (model: Model, role: Role, ending: Ending): Model => {
  const n = Arr.length(model.attempts) + 1
  const start = model.worktree
  const reviewed = role === Roles.Reviewer ? Option.some(start) : model.reviewed
  const startEvents = admittedLaunch(
    n,
    role,
    model.position,
    Arr.length(model.counted),
    start,
  )
  const end = attemptEndTree(n, role, start)
  const started: Model = {
    ...model,
    attempts: Arr.append(model.attempts, {
      n,
      role,
      parent: model.position,
      outcome: Option.none(),
      withdrawn: false,
      reviewedBefore: model.reviewed,
      reviewedAt: Option.none(),
    }),
    counted:
      role === Roles.Corrector ? Arr.append(model.counted, n) : model.counted,
    reviewed,
  }
  return Option.match(ending.outcome, {
    onNone: () =>
      logged(started, Arr.appendAll(startEvents, endedByTheOwner(n))),
    onSome: (outcome) => ({
      ...logged(started, [
        ...startEvents,
        ...ended(n, role, outcome),
        keptAtEnd(n, end),
      ]),
      attempts: changed(started, n, (a) => ({
        ...a,
        outcome: Option.some(outcome),
        reviewedAt: reviewed,
      })),
      position: Option.some(n),
      worktree: end,
    }),
  })
}

/**
 * How a restore's request ends: complete, incomplete, unverified, or with no
 * result (a crash).
 */
export type RestoreEnding = "complete" | "incomplete" | "unverified" | "crash"

/** The endings of a first request; a rerun always appends a result. */
export const firstEndings: ReadonlyArray<RestoreEnding> = [
  "complete",
  "incomplete",
  "unverified",
  "crash",
]

export const rerunEndings: ReadonlyArray<RestoreEnding> = [
  "complete",
  "incomplete",
  "unverified",
]

/** The weight of a restore's ending. */
export const restoreWeight = (ending: RestoreEnding): number =>
  ending === "complete" ? Weights.restored : Weights.heldResult

/** The held request with `last` as its last result. */
export const heldWith = (model: Model, last: HeldResult): Model => ({
  ...model,
  held: Option.map(model.held, (held) => ({
    ...held,
    last: Option.some(last),
  })),
})

/**
 * The model with `request` appended and held, unless a request is held already
 * (a rerun).
 */
export const requested = (
  model: Model,
  request: RetryRequested | BackUpRequested,
): Model =>
  Option.isSome(model.held)
    ? model
    : {
        ...logged(model, [request]),
        held: Option.some({ request, last: Option.none() }),
      }

/** The owner's note on a retry. */
const retryNote = "Run it again."

/** The owner's note on a back-up. */
export const backUpNote = "Back up."

/**
 * The retry request of attempt `a`, carrying its kept start tree; none when
 * its start was not kept.
 */
export const retryRequestOf = (
  model: Model,
  a: ModelAttempt,
): Option.Option<RetryRequested> =>
  Option.map(
    keptStartIn(model.events, opId(a.n)),
    (kept) =>
      new RetryRequested({
        sessionId,
        endedOpId: opId(a.n),
        tree: kept.tree,
        excludeDigest: kept.excludeDigest,
        note: retryNote,
      }),
  )

/**
 * The retry of attempt `n` by `request`: the request unless one is held,
 * then its result; a completed one puts the attempt's kept start tree back
 * in the work tree.
 */
export const retry = (
  model: Model,
  request: RetryRequested,
  n: number,
  ending: RestoreEnding,
): Model => {
  const asked = requested(model, request)
  return ending === "complete"
    ? {
        ...withdrawn(logged(asked, [stepRetried(n)]), n),
        worktree: request.tree,
      }
    : ending === "incomplete"
      ? heldWith(logged(asked, [retryIncomplete(n)]), retryIncomplete(n))
      : ending === "unverified"
        ? heldWith(logged(asked, [retryUnverified(n)]), retryUnverified(n))
        : asked
}

/**
 * `StepRetried`: n is withdrawn, uncounted, and the line returns to where it
 * started.
 */
export const withdrawn = (model: Model, n: number): Model =>
  Option.match(attemptN(model, n), {
    onNone: () => model,
    onSome: (a) => ({
      ...model,
      attempts: changed(model, n, (it) => ({ ...it, withdrawn: true })),
      position: a.parent,
      counted: Arr.filter(model.counted, (c) => c !== n),
      reviewed: a.reviewedBefore,
      held: Option.none(),
    }),
  })
