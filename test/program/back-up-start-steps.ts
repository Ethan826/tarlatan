// The steps of C9's model (back-up-start-model.ts): a launch of each role
// with its batches as the commands append them, some of its trees left
// unkept, a session already reviewed twice, a logged change, and a back-up,
// completed or held and run again.
import { Array as Arr, Option } from "effect"
import { BackUpRequested } from "../../src/domain/events.ts"
import type { BackUpTarget } from "../../src/domain/session-commands.ts"
import type { Revision } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Crashed,
  RateLimited,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { usable as usableFor } from "../../src/features/step-outcome.ts"
import { keptAtEnd } from "../features/line-kept-trees.ts"
import { changeTree, loggedChange } from "../features/line-changes.ts"
import {
  backedUp,
  backUpIncomplete,
  endTree,
  keptAtStart,
} from "../features/line-requests.ts"
import {
  approved,
  finished,
  hash,
  intended,
  sessionId,
} from "../features/session-fixtures.ts"
import { pointOf, type RunModel } from "./back-up-start-model.ts"

/** The outcomes an attempt of `role` may end with, usable first. */
const outcomesOf = (role: Role): ReadonlyArray<StepOutcome> =>
  role === Roles.Reviewer
    ? [new ChangesRequested(), new Success(), new Unclassified()]
    : [new Success(), new Crashed({ signal: "SIGKILL" })]

/** The outcome `choice` picks for `role`, rate-limited one time in four. */
const outcomeOf = (role: Role, choice: number): StepOutcome =>
  choice % 4 === 3
    ? new RateLimited({ windows: [] })
    : Option.getOrElse(
        Arr.get(outcomesOf(role), choice % Arr.length(outcomesOf(role))),
        () => new Success(),
      )

/** The start a launch keeps: the current tree, unless it drops it. */
const startOf = (model: RunModel, keeps: boolean): Option.Option<Revision> =>
  keeps ? Option.some(model.current) : Option.none()

/**
 * Which of a launch's trees are kept: its start (a review's always) and
 * an editing attempt's end (a review's always).
 */
export interface Keeps {
  readonly start: boolean
  readonly end: boolean
}

/** Every tree kept, as a launch of this release keeps them. */
export const keepsAll: Keeps = { start: true, end: true }

/**
 * Attempt n of `role`, launched from the position on the current tree, its
 * start and end kept as `keeps` says, ending as `choice` picks; an editing
 * attempt leaves its own end tree, which is current when it is usable
 * whether or not it was kept.
 */
export const launched = (
  model: RunModel,
  role: Role,
  choice: number,
  keeps: Keeps,
): RunModel => {
  const n = Arr.length(model.attempts) + 1
  const outcome = outcomeOf(role, choice)
  const isReview = role === Roles.Reviewer
  const start = startOf(model, isReview || keeps.start)
  const own = isReview ? model.current : endTree(n)
  const ownKept = isReview || keeps.end
  const usable = usableFor(role, outcome)
  const from = Option.getOrElse(model.position, () => 0)
  const events: ReadonlyArray<ProjectEvent> = [
    ...(isReview ? [approved(from, role, model.current)] : []),
    intended(n, role),
    ...Option.toArray(Option.map(start, (tree) => keptAtStart(n, tree))),
    finished(n, outcome),
    ...(ownKept ? [keptAtEnd(n, own)] : []),
  ]
  const parent = model.position
  const attempt = { n, role, parent, usable, start, own, ownKept }
  return {
    ...model,
    events: [...model.events, ...events],
    attempts: [...model.attempts, attempt],
    position: Option.some(n),
    current: usable && !isReview ? own : model.current,
  }
}

/** The launches of {@link reviewedTwice}, in order. */
const twiceReviewedRoles: ReadonlyArray<Role> = [
  Roles.Implementer,
  Roles.Reviewer,
  Roles.Corrector,
  Roles.Reviewer,
]

/**
 * `model` with an implementation, a review asking for changes, a
 * correction and a second review, each usable and each tree kept. The
 * reviews were handed distinct trees, the implementation's end and the
 * correction's, so once an attempt follows the second review a back-up
 * to the first is a target of the parent's role at another position, with
 * a tree that differs from the one the parent restores (finding F5 of
 * review mxdgizrc-u04zr5).
 */
export const reviewedTwice = (model: RunModel): RunModel =>
  Arr.reduce(twiceReviewedRoles, model, (built, role) =>
    launched(built, role, 0, keepsAll),
  )

/** A logged change from the current tree to a tree no other step uses. */
export const changedOnce = (model: RunModel): RunModel => {
  const k = model.changes + 1
  const events = loggedChange(k, model.current, changeTree(k))
  return {
    ...model,
    events: [...model.events, ...events],
    changes: k,
    current: changeTree(k),
  }
}

/** A back-up to `target` restoring `tree`, held when `held`. */
export const backedUpTo = (
  model: RunModel,
  target: BackUpTarget,
  tree: Revision,
  held: boolean,
): RunModel => {
  const request = new BackUpRequested({
    sessionId,
    target,
    tree,
    excludeDigest: hash,
    keepCount: false,
    note: "Back up.",
  })
  return held
    ? {
        ...model,
        events: [...model.events, request, backUpIncomplete(target)],
        held: Option.some(request),
      }
    : completed({ ...model, events: [...model.events, request] }, request)
}

/** The back-up `request` completed: its result, its tree current. */
export const completed = (
  model: RunModel,
  request: BackUpRequested,
): RunModel => ({
  ...model,
  events: [...model.events, backedUp(request.target)],
  position: pointOf(model, request.target),
  current: request.tree,
  held: Option.none(),
})
