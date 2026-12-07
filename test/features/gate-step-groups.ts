// The steps the standing-gate model allows (dogfood-23 owner ruling 2;
// correction finding F4): from a session whose implementation finished
// usable, a pending attempt's retry, the implementation after a back-up to
// the open, and from a finished attempt its reviews of both clients and
// scopes with every ending, a correction or an overrule after a review that
// asked for changes, a back-up to any usable attempt or the open, and a
// logged change. gate-run.ts picks among them by a generated choice.
import { Option, Schema } from "effect"
import {
  ChangesRequested,
  Crashed,
  type StepOutcome,
  Success,
} from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { openedKept } from "./command-fixtures.ts"
import {
  claudeSince,
  claudeWhole,
  codexSince,
  codexWhole,
  type ReviewBy,
} from "./gate-fixtures.ts"
import {
  backedUpTo,
  edited,
  finishedUsable,
  type GateAttempt,
  type GateModel,
  lineOf,
  overruledAt,
  retriedAttempt,
  reviewedBy,
  reviewEndings,
} from "./gate-model.ts"
import { changeTree, loggedChange } from "./line-changes.ts"
import { treeA } from "./session-fixtures.ts"

/** One step the model may take, by name. */
export interface GateStepChoice {
  readonly name: string
  readonly apply: (model: GateModel) => GateModel
}

/** A session opened, with its implementation finished usable. */
export const gateInitial: GateModel = edited(
  { events: openedKept, attempts: [], position: Option.none(), rulings: 0 },
  Roles.Implementer,
  new Success(),
)

/** An edit by `role` ending with `outcome`. */
const editStep = (
  name: string,
  role: Role,
  outcome: StepOutcome,
): GateStepChoice => ({
  name,
  apply: (model) => edited(model, role, outcome),
})

/** The name of the review step by `by` ending as `reviewEndings[index]`. */
export const reviewStepName = (by: ReviewBy, index: number) =>
  `review ${by.client} ${by.scope} ending ${String(index)}`

/** The name of the back-up step to attempt `target`, or to the open. */
export const backUpStepName = (target: Option.Option<number>) =>
  `back-up ${String(Option.getOrNull(target))}`

/** A review by `by` with each ending. */
const reviewsBy = (by: ReviewBy): ReadonlyArray<GateStepChoice> =>
  reviewEndings.map((ending, index) => ({
    name: reviewStepName(by, index),
    apply: (model) => reviewedBy(model, by, ending),
  }))

/** Every review step; since-last only with a usable review on the line. */
const reviewSteps = (model: GateModel): ReadonlyArray<GateStepChoice> => {
  const reviewed = lineOf(model).some(
    (a) => a.role === Roles.Reviewer && finishedUsable(a),
  )
  const kinds = reviewed
    ? [codexWhole, claudeWhole, codexSince, claudeSince]
    : [codexWhole, claudeWhole]
  return kinds.flatMap(reviewsBy)
}

/** The first finding of review `a` not yet overruled, as a step. */
const overruleSteps = (a: GateAttempt): ReadonlyArray<GateStepChoice> =>
  Option.getOrElse(a.findings, () => [])
    .filter((id) => !a.overruled.includes(id))
    .slice(0, 1)
    .map((id) => ({
      name: `overrule ${id}`,
      apply: (model) => overruledAt(model, a.n, id),
    }))

/** The steps after review `a` asked for changes: correct, or overrule. */
const changeSteps = (a: GateAttempt): ReadonlyArray<GateStepChoice> => [
  editStep("correct", Roles.Corrector, new Success()),
  editStep("correct crashed", Roles.Corrector, new Crashed({ signal: "X" })),
  ...overruleSteps(a),
]

/** Whether review `a` asked for changes. */
const askedChanges = (a: GateAttempt) =>
  a.role === Roles.Reviewer &&
  Option.exists(a.outcome, Schema.is(ChangesRequested))

/** A back-up to each usable attempt on the line, and to the open. */
const backUpSteps = (model: GateModel): ReadonlyArray<GateStepChoice> =>
  [
    Option.none<number>(),
    ...lineOf(model)
      .filter(finishedUsable)
      .map((a) => Option.some(a.n)),
  ].map((target) => ({
    name: backUpStepName(target),
    apply: (m) => backedUpTo(m, target),
  }))

/** A logged change from the current tree to a tree of its own. */
const changed: GateStepChoice = {
  name: "change",
  apply: (model) => ({
    ...model,
    events: [
      ...model.events,
      ...loggedChange(model.events.length, treeA, changeTree(1)),
    ],
  }),
}

/** The steps from a finished attempt `a` at the position. */
const stepsAt = (
  model: GateModel,
  a: GateAttempt,
): ReadonlyArray<ReadonlyArray<GateStepChoice>> =>
  finishedUsable(a)
    ? [
        reviewSteps(model),
        askedChanges(a) ? changeSteps(a) : [],
        backUpSteps(model),
        [changed],
      ]
    : [backUpSteps(model)]

/** The groups of steps the model allows, each a list to pick from. */
export const gateGroupsOf = (
  model: GateModel,
): ReadonlyArray<ReadonlyArray<GateStepChoice>> => {
  const pending = model.attempts.find(
    (a) => !a.withdrawn && Option.isNone(a.outcome),
  )
  if (pending !== undefined)
    return [[{ name: "retry", apply: (m) => retriedAttempt(m, pending.n) }]]
  const at = Option.flatMap(model.position, (n) =>
    Option.fromNullishOr(model.attempts.find((a) => a.n === n)),
  )
  return Option.match(at, {
    onNone: () => [[editStep("implement", Roles.Implementer, new Success())]],
    onSome: (a) => stepsAt(model, a).filter((group) => group.length > 0),
  })
}
