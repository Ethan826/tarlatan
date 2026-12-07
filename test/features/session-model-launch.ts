// The session model's reading of its log: which attempts are corrections,
// current, superseded or withdrawn, usable, and the state and targets the
// model expects; the kept trees read from the log; and the `Ending` type.
import { Roles } from "../../src/domain/roles.ts"
import { Option, Array as Arr, Schema } from "effect"
import {
  Success,
  ChangesRequested,
  type StepOutcome,
} from "../../src/domain/outcomes.ts"
import {
  type BackUpTarget,
  SnapshotKept,
  BackUpToOpen,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { toOpen, toAttempt } from "./line-requests.ts"
import {
  type KeptPoint,
  KeptAtStart,
  KeptAtEnd,
  KeptAtOpen,
} from "../../src/domain/kept-points.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { opId } from "./session-fixtures.ts"
import {
  type Model,
  type ModelAttempt,
  type ModelKind,
  attemptN,
  attemptWith,
  isDone,
  isPending,
} from "./session-model-state.ts"

/** Whether the attempt is a correction. */
export const isCorrection = (a: ModelAttempt): boolean =>
  a.role === Roles.Corrector

/** The chain of parents from `point` back to the open, oldest first. */
export const chainOf = (
  model: Model,
  point: Option.Option<number>,
): ReadonlyArray<number> =>
  Option.match(point, {
    onNone: () => [],
    onSome: (n) =>
      Arr.append(
        chainOf(
          model,
          Option.flatMap(attemptN(model, n), (a) => a.parent),
        ),
        n,
      ),
  })

/** The current line: the chain from the position. */
export const modelCurrent = (model: Model): ReadonlyArray<number> =>
  chainOf(model, model.position)

/** The finished attempts off the current line, in launch order. */
export const modelSuperseded = (model: Model): ReadonlyArray<number> =>
  Arr.map(
    Arr.filter(
      model.attempts,
      (a) => isDone(a) && !Arr.contains(modelCurrent(model), a.n),
    ),
    (a) => a.n,
  )

/** The withdrawn attempts, in launch order. */
export const modelWithdrawn = (model: Model): ReadonlyArray<number> =>
  Arr.map(
    Arr.filter(model.attempts, (a) => a.withdrawn),
    (a) => a.n,
  )

/** The attempt that runs or was ended, if any. */
export const pending = (model: Model): Option.Option<ModelAttempt> =>
  Arr.findFirst(model.attempts, isPending)

/**
 * Whether a finished attempt is usable: any success, or a review asking for
 * changes.
 */
export const isUsable = (a: ModelAttempt): boolean =>
  Option.exists(
    a.outcome,
    (outcome) =>
      Schema.is(Success)(outcome) ||
      (a.role === Roles.Reviewer && Schema.is(ChangesRequested)(outcome)),
  )

/** Whether the attempt is a review that asked for changes. */
export const askedForChanges = (a: ModelAttempt): boolean =>
  a.role === Roles.Reviewer &&
  Option.exists(a.outcome, Schema.is(ChangesRequested))

/**
 * The back-up targets: the open, then the usable attempts on the current line,
 * oldest first.
 */
export const modelTargets = (model: Model): ReadonlyArray<BackUpTarget> => [
  toOpen,
  ...Arr.map(
    Arr.filter(modelCurrent(model), (n) =>
      Option.exists(attemptN(model, n), isUsable),
    ),
    toAttempt,
  ),
]

/** The state's kind and the attempt awaited, as the model sees them. */
export const modelState = (
  model: Model,
): { readonly kind: ModelKind; readonly awaited: Option.Option<number> } =>
  Option.isSome(pending(model))
    ? { kind: "Interrupted", awaited: Option.none() }
    : model.rejected
      ? { kind: "Rejected", awaited: Option.none() }
      : Option.isNone(model.position)
        ? { kind: "OpenNoAttempt", awaited: Option.none() }
        : { kind: "AwaitingHandoff", awaited: model.position }

/** Appends `events` to the model's log. */
export const logged = (
  model: Model,
  events: ReadonlyArray<ProjectEvent>,
): Model => ({
  ...model,
  events: Arr.appendAll(model.events, events),
})

/** The latest `SnapshotKept` in `events` whose point `isPoint` accepts. */
const lastKept = (
  events: ReadonlyArray<ProjectEvent>,
  isPoint: (point: KeptPoint) => boolean,
) =>
  Arr.findLast(Arr.filter(events, Schema.is(SnapshotKept)), (kept) =>
    isPoint(kept.point),
  )

/**
 * The `SnapshotKept(KeptAtStart)` of attempt `id` in `events`, read from
 * the log as the test's own lookup, apart from Program's.
 */
export const keptStartIn = (
  events: ReadonlyArray<ProjectEvent>,
  id: OpId,
): Option.Option<SnapshotKept> =>
  lastKept(
    events,
    (point) => Schema.is(KeptAtStart)(point) && point.opId === id,
  )

/**
 * The `SnapshotKept(KeptAtEnd)` of attempt `id` in `events`, read from the log
 * as {@link keptStartIn} is.
 */
export const keptEndIn = (
  events: ReadonlyArray<ProjectEvent>,
  id: OpId,
): Option.Option<SnapshotKept> =>
  lastKept(events, (point) => Schema.is(KeptAtEnd)(point) && point.opId === id)

/**
 * The kept tree a back-up to `target` restores, read from the model's log
 * (dogfood-8c owner ruling 5): the open tree, a review's start (the tree
 * it was given), or another attempt's end tree. Since dogfood-25 (owner
 * ruling 4) a back-up to the parent of the model's last attempt, while
 * that attempt is on the current line, restores that attempt's kept start
 * instead, and the target's own tree when the start was not kept.
 */
export const keptForTarget = (
  model: Model,
  target: BackUpTarget,
): Option.Option<SnapshotKept> =>
  Option.orElse(
    Option.flatMap(parentStartOf(model, target), (n) =>
      keptStartIn(model.events, opId(n)),
    ),
    () => keptOwnTree(model, target),
  )

/** The tree `target` itself restores, as before dogfood-25. */
const keptOwnTree = (
  model: Model,
  target: BackUpTarget,
): Option.Option<SnapshotKept> =>
  Schema.is(BackUpToOpen)(target)
    ? lastKept(model.events, Schema.is(KeptAtOpen))
    : Option.exists(
          attemptWith(model, target.opId),
          (a) => a.role === Roles.Reviewer,
        )
      ? keptStartIn(model.events, target.opId)
      : keptEndIn(model.events, target.opId)

/**
 * The model's last attempt, by launch order, when it is on the current
 * line and `target` is its parent; none otherwise.
 */
const parentStartOf = (
  model: Model,
  target: BackUpTarget,
): Option.Option<number> =>
  Option.map(
    Option.filter(
      Arr.last(model.attempts),
      (last) =>
        Arr.contains(modelCurrent(model), last.n) &&
        samePoint(last.parent, targetPoint(model, target)),
    ),
    (last) => last.n,
  )

/** Whether two model points are the same: both the open, or one attempt. */
const samePoint = (
  one: Option.Option<number>,
  other: Option.Option<number>,
): boolean =>
  Option.match(one, {
    onNone: () => Option.isNone(other),
    onSome: (n) => Option.contains(other, n),
  })

/** The model's point `target` names: none for the open. */
const targetPoint = (
  model: Model,
  target: BackUpTarget,
): Option.Option<number> =>
  Schema.is(BackUpToOpen)(target)
    ? Option.none()
    : Option.map(attemptWith(model, target.opId), (a) => a.n)

/**
 * How a launched attempt ends, an outcome or none for the owner's end, and its
 * weight.
 */
export interface Ending {
  readonly outcome: Option.Option<StepOutcome>
  readonly weight: number
}
