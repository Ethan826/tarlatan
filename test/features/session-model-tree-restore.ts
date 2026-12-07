// The current-tree model's wrapping of the base model's actions (dogfood-22
// owner ruling 4, F3): a launch in each way it may keep its end
// (session-model-tree-launch.ts); a completed retry or back-up makes the
// tree of the request it answers current, the request held before it or
// the one it appended; anything else leaves the tree as it was.
import { Array as Arr, Option, Schema } from "effect"
import {
  BackedUp,
  BackUpRequested,
  RetryRequested,
  StepRetried,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { isUsable, modelCurrent } from "./session-model-launch.ts"
import {
  attemptN,
  type Model,
  type ModelAction,
} from "./session-model-state.ts"
import { launchVariants } from "./session-model-tree-launch.ts"
import {
  type TreeAction,
  TreeCoverage,
  type TreeCovered,
  type TreeModel,
} from "./session-model-tree.ts"

/** The tree model's actions wrapping `action` of the base model. */
export const wrapped = (
  model: TreeModel,
  action: ModelAction,
): ReadonlyArray<TreeAction> => {
  const after = action.apply(model.base)
  return Arr.length(after.attempts) > Arr.length(model.base.attempts)
    ? launchVariants(model, action, after)
    : [restoreOrOther(model, action, after)]
}

/** Whether an event is a retry's or a back-up's request. */
const isRequest = Schema.is(Schema.Union([RetryRequested, BackUpRequested]))

/**
 * A base action that launches nothing: a completed retry or back-up makes
 * its request's tree current; anything else leaves the tree as it was.
 */
const restoreOrOther = (
  model: TreeModel,
  action: ModelAction,
  after: Model,
): TreeAction => {
  const appended = Arr.drop(after.events, Arr.length(model.base.events))
  const request = requestOf(model.base, appended)
  const completed = Arr.some(
    appended,
    (event) => Schema.is(StepRetried)(event) || Schema.is(BackedUp)(event),
  )
  const answered = Option.filter(request, () => completed)
  const expected = Option.match(answered, {
    onNone: () => model.expected,
    onSome: (it) => Option.some(it.tree),
  })
  return {
    name: action.name,
    covers: restoreCovers(model, answered),
    weight: action.weight,
    apply: () => ({ ...model, base: after, expected }),
  }
}

/** The request a restore answers: the held one, or the one it appended. */
const requestOf = (
  before: Model,
  appended: ReadonlyArray<ProjectEvent>,
): Option.Option<RetryRequested | BackUpRequested> =>
  Option.orElse(heldRequest(before), () => Arr.findLast(appended, isRequest))

/** The request held in `model`, if any. */
const heldRequest = (model: Model) =>
  Option.map(model.held, (held) => held.request)

/**
 * Whether the line before the restore holds a usable review (dogfood-23
 * owner ruling 13; correction finding F2): an attempt on the model's
 * current line, the chain of parents from its position (dogfood-24 owner
 * ruling 10), not withdrawn, that reviewed and ended usable. A review a
 * back-up superseded is off the line and does not count.
 */
const reviewedOnLine = (model: TreeModel) =>
  Arr.some(
    Arr.getSomes(
      Arr.map(modelCurrent(model.base), (n) => attemptN(model.base, n)),
    ),
    (a) => a.role === Roles.Reviewer && !a.withdrawn && isUsable(a),
  )

/**
 * What a completed restore covers: a request tree unlike the current one,
 * both known (dogfood-22 review 5 F1), on a line that holds a usable
 * review (dogfood-23 owner ruling 13); an unknown current tree, or a line
 * with no usable review, covers nothing.
 */
export const restoreCovers = (
  model: TreeModel,
  answered: Option.Option<RetryRequested | BackUpRequested>,
): ReadonlyArray<TreeCovered> =>
  Option.match(
    Option.filter(
      answered,
      (it) =>
        reviewedOnLine(model) &&
        Option.isSome(model.expected) &&
        !Option.contains(model.expected, it.tree),
    ),
    {
      onNone: () => [],
      onSome: (it) =>
        Schema.is(RetryRequested)(it)
          ? [TreeCoverage.RetryTreeDiffers]
          : [TreeCoverage.BackUpTreeDiffers],
    },
  )
