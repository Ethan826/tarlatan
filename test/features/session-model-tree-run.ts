// The current-tree property's run (dogfood-22, the task's test row F7): the
// tree model's action groups, the seeded steps a choice sequence takes, the
// check of the fold against the model at every event prefix and after every
// step, and what a fixed run covers. The diverged group and the weight of a
// moved review's end (session-model-tree-diverged.ts,
// session-model-tree-launch.ts) let the fixed run reach a retry between two
// known, different trees (dogfood-23 correction finding F3).
import { expect } from "@effect/vitest"
import {
  Arbitrary,
  Array as Arr,
  Effect,
  MutableHashSet,
  Option,
  Record as Rec,
} from "effect"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { currentTreeOf } from "../../src/features/session-current-tree.ts"
import { foldSession } from "../../src/features/session.ts"
import { actionGroupsOf } from "./session-model-groups.ts"
import { mixed, pickWeighted, stepSalt } from "./session-line-steps.ts"
import { choicesArbitrary } from "./session-line-launch-checks.ts"
import {
  changeAction,
  initialTreeModel,
  shownTree,
  type TreeAction,
  TreeCoverage,
  type TreeCovered,
  type TreeModel,
} from "./session-model-tree.ts"
import { mismatchesNow } from "./session-model-tree-mismatch.ts"
import { wrapped } from "./session-model-tree-restore.ts"
import { prefixesShowExpected } from "./session-model-tree-prefix.ts"
import { divergedLaunches } from "./session-model-tree-diverged.ts"

/** A weighted group of the tree model's actions. */
interface TreeGroup {
  readonly weight: number
  readonly actions: ReadonlyArray<TreeAction>
}

/** One step: the model before, the action taken, the model after. */
export interface TreeStep {
  readonly before: TreeModel
  readonly action: Option.Option<TreeAction>
  readonly model: TreeModel
}

/** The weights of the groups the tree model adds to the base model's. */
const TreeWeights = { change: 2, mismatch: 1, diverged: 6 } as const

/**
 * The property's fixed run: its sequences and its seed. 100 sequences, not
 * dogfood-22's 60, so that the chain a retry between two known, different
 * trees needs (a moved review asking for changes, a correction the owner
 * ends, a completed retry) comes up several times over.
 */
export const treeRuns = 100

export const treeSeed = 20261205

/**
 * The groups the tree model allows: the base model's, each action wrapped
 * (a launch in each way it may keep its end), `tl change`, the
 * hand-built completions, and the owner-ended corrections of the diverged
 * state; empty groups are left out.
 */
export const treeGroupsOf = (model: TreeModel): ReadonlyArray<TreeGroup> =>
  Arr.filter(
    [
      ...Arr.map(actionGroupsOf(model.base), (group) => ({
        weight: group.weight,
        actions: Arr.flatMap(group.actions, (action) => wrapped(model, action)),
      })),
      { weight: TreeWeights.change, actions: changeAction(model) },
      { weight: TreeWeights.mismatch, actions: mismatchesNow(model) },
      { weight: TreeWeights.diverged, actions: divergedLaunches(model) },
    ],
    (group) => Arr.isReadonlyArrayNonEmpty(group.actions),
  )

/** The action `choice` picks in `model`, as the line property picks. */
const chosen = (
  model: TreeModel,
  choice: number,
): Option.Option<TreeAction> => {
  const salt = Math.imul(Arr.length(model.base.events), stepSalt)
  const roll = mixed(choice + salt)
  return Option.flatMap(
    pickWeighted(treeGroupsOf(model), (group) => group.weight, roll),
    (picked) =>
      pickWeighted(picked.actions, (action) => action.weight, mixed(roll)),
  )
}

/** The step from `previous`'s model that `choice` picks. */
const stepFrom = (previous: TreeStep, choice: number): TreeStep => {
  const before = previous.model
  const action = chosen(before, choice)
  return {
    before,
    action,
    model: Option.match(action, {
      onNone: () => before,
      onSome: (picked) => picked.apply(before),
    }),
  }
}

/** The steps after each choice, from a session just opened. */
export const treeRun = (
  choices: ReadonlyArray<number>,
): ReadonlyArray<TreeStep> =>
  Arr.scan(
    choices,
    {
      before: initialTreeModel,
      action: Option.none(),
      model: initialTreeModel,
    },
    stepFrom,
  )

/**
 * The fold of the model's log shows the model's own current tree: the
 * rules' reading and the open session's fact both equal it in
 * `OpenNoAttempt` and a usable `AwaitingHandoff`, and both are none in
 * every other state.
 */
export const foldShowsModelTree = (step: TreeStep) => {
  const state = foldSession(step.model.base.events).state
  const expected = shownTree(step.model)
  const name = Option.match(step.action, {
    onNone: () => "the open",
    onSome: (action) => action.name,
  })
  expect(currentTreeOf(state), name).toEqual(expected)
  expect(
    Option.flatMap(openSessionOf(state), (session) => session.currentTree),
    name,
  ).toEqual(expected)
}

/**
 * Checks one generated sequence at every event prefix inside each action
 * (session-model-tree-prefix.ts; correction finding 12), then after it.
 */
export const treeChecked = (choices: ReadonlyArray<number>) => {
  Arr.forEach(treeRun(choices), (step) => {
    Option.match(step.action, {
      onNone: () => undefined,
      onSome: (action) => {
        prefixesShowExpected({
          name: action.name,
          before: step.before,
          after: step.model,
        })
      },
    })
    foldShowsModelTree(step)
  })
  return true
}

/** The property's input, as `it.prop` builds it from `{ choices }`. */
export const treeInput = Arbitrary.all({ choices: choicesArbitrary })

/** What the steps' actions cover. */
const coveredBy = (
  steps: ReadonlyArray<TreeStep>,
): ReadonlyArray<TreeCovered> =>
  Arr.flatMap(steps, (step) =>
    Option.match(step.action, {
      onNone: () => [],
      onSome: (action) => action.covers,
    }),
  )

/**
 * What the fixed run covers: the same input, runs and seed as the
 * property, run again recording into a set this run owns.
 */
export const treeCoverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<TreeCovered>()
  const result = yield* Arbitrary.checkEffect(
    treeInput,
    ({ choices }) => {
      Arr.forEach(coveredBy(treeRun(choices)), (kind) =>
        MutableHashSet.add(covered, kind),
      )
      return true
    },
    { runs: treeRuns, seed: treeSeed },
  )
  const missing = Arr.filter(
    Rec.values(TreeCoverage),
    (kind) => !MutableHashSet.has(covered, kind),
  )
  return { result, missing }
})
