// The current tree at every event prefix inside one action of the tree
// model (dogfood-22 correction finding 12). An action may append several
// events, and a check only after the whole batch would let a later event
// mask a wrong step: a fold that moved the tree on a `SnapshotKept` at
// `KeptAtChange` would be put right by the `ChangeRecorded` after it. Here
// each prefix that ends inside an action's batch is checked against an
// expectation built from the model, not from the fold: before the batch's
// one event that moves the tree (a `ChangeRecorded`, a `StepRetried`, a
// `BackedUp`, or the `Finished` of a usable implementation or correction
// the action launched), the tree before the action; from it on, the tree
// after the action, which for a launched edit is its end kept so far in the
// prefix, none before that end is kept. The fold's state says only whether
// a tree is shown (`OpenNoAttempt` or a usable `AwaitingHandoff`), as the
// rules read it.
import { expect } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import {
  BackedUp,
  ChangeRecorded,
  Finished,
  StepRetried,
} from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { hasCurrentTree } from "../../src/features/command-rules-drift.ts"
import { currentTreeOf } from "../../src/features/session-current-tree.ts"
import { foldSession } from "../../src/features/session.ts"
import { isUsable, keptEndIn } from "./session-model-launch.ts"
import type { ModelAttempt } from "./session-model-state.ts"
import { opId } from "./session-fixtures.ts"
import type { TreeModel } from "./session-model-tree.ts"

/** One action as the prefix check reads it: the model before and after. */
export interface PrefixStep {
  readonly name: string
  readonly before: TreeModel
  readonly after: TreeModel
}

/** Whether an event is a change or a restore's completion. */
const isRestoreOrChange = Schema.is(
  Schema.Union([ChangeRecorded, StepRetried, BackedUp]),
)

/**
 * Checks the fold at every prefix of `step`'s appended events but the
 * whole batch, which the model's own check after the action covers.
 */
export const prefixesShowExpected = (step: PrefixStep) => {
  const kept = Arr.length(step.before.base.events)
  const appended = Arr.drop(step.after.base.events, kept)
  const moving = Arr.findFirstIndex(appended, movesTree(step))
  for (const length of innerLengths(appended)) {
    const prefix = Arr.take(step.after.base.events, kept + length)
    const moved = Option.exists(moving, (at) => at < length)
    const shown = shownAt(step, prefix, moved)
    const found = currentTreeOf(foldSession(prefix).state)
    expect(found, labelOf(step, length)).toEqual(shown)
  }
}

/** The lengths of the prefixes that end inside a batch: 1 to all but one. */
const innerLengths = (appended: ReadonlyArray<ProjectEvent>) =>
  Arr.makeBy(Math.max(0, Arr.length(appended) - 1), (index) => index + 1)

/** How a failure names the prefix. */
const labelOf = (step: PrefixStep, length: number) =>
  `${step.name}, after ${String(length)} of its events`

/** The expected tree where the fold's state shows one, else none. */
const shownAt = (
  step: PrefixStep,
  prefix: ReadonlyArray<ProjectEvent>,
  moved: boolean,
): Option.Option<Revision> =>
  hasCurrentTree(foldSession(prefix).state)
    ? expectedAt(step, prefix, moved)
    : Option.none()

/** Whether `step` launched an attempt. */
const launches = (step: PrefixStep): boolean =>
  Arr.length(step.after.base.attempts) > Arr.length(step.before.base.attempts)

/** Whether `a` is a usable implementation or correction `step` launched. */
const isEditOf =
  (step: PrefixStep) =>
  (a: ModelAttempt): boolean =>
    launches(step) && a.role !== Roles.Reviewer && isUsable(a)

/** The usable implementation or correction `step` launched, if any. */
const launchedEdit = (step: PrefixStep): Option.Option<ModelAttempt> =>
  Option.filter(Arr.last(step.after.base.attempts), isEditOf(step))

/** Whether `event` finishes the edit `step` launched. */
const finishesEdit = (step: PrefixStep, event: ProjectEvent): boolean =>
  Schema.is(Finished)(event) &&
  Option.exists(launchedEdit(step), (a) => event.opId === opId(a.n))

/** Whether `event` is the one event of `step` that moves the tree. */
const movesTree =
  (step: PrefixStep) =>
  (event: ProjectEvent): boolean =>
    isRestoreOrChange(event) || finishesEdit(step, event)

/**
 * The tree the model expects at `prefix`: the tree before the action until
 * the moving event (`moved`), then the tree after it.
 */
const expectedAt = (
  step: PrefixStep,
  prefix: ReadonlyArray<ProjectEvent>,
  moved: boolean,
): Option.Option<Revision> =>
  moved ? expectedAfter(step, prefix) : step.before.expected

/** The tree after the action: a launched edit's end as far as kept. */
const expectedAfter = (
  step: PrefixStep,
  prefix: ReadonlyArray<ProjectEvent>,
): Option.Option<Revision> =>
  Option.match(launchedEdit(step), {
    onNone: () => step.after.expected,
    onSome: (a) => keptTreeOf(prefix, a),
  })

/** Attempt `a`'s end tree as `prefix` kept it, if it did. */
const keptTreeOf = (prefix: ReadonlyArray<ProjectEvent>, a: ModelAttempt) =>
  Option.map(keptEndIn(prefix, opId(a.n)), (kept) => kept.tree)
