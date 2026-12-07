// The `nextReview` property's run (dogfood-24 owner ruling 5, the task's
// "nextReview, generated" row): a generated policy over {codex, claude}^3 x
// {whole, since-last}, an opening of named steps, then generated choices
// through the steps of gate-step-groups.ts, as gate-run.ts walks them. At
// every event prefix, inside a step's batch and after it, the fold's
// `nextReview` equals the reference of next-review-reference.ts. The
// openings exist for coverage: each reaches, in its own steps and under the
// generated policy, a case the property must witness (next-review-cover.ts).
import { expect } from "@effect/vitest"
import { Arbitrary, Array as Arr, Option, Schema } from "effect"
import { ReviewSchedule } from "../../src/domain/client-policy.ts"
import {
  BackedUp,
  FindingOverruled,
  Finished,
  StepRetried,
} from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import type { ReviewBy } from "./gate-fixtures.ts"
import type { GateModel } from "./gate-model.ts"
import {
  backUpStepName,
  gateGroupsOf,
  type GateStepChoice,
  reviewStepName,
} from "./gate-step-groups.ts"
import { initialUnder, referenceNext } from "./next-review-reference.ts"

/** One step of a run: the model before, the step's name, the model after. */
export interface ReviewStep {
  readonly before: GateModel
  readonly name: string
  readonly after: GateModel
}

/** The property's fixed run: 400 runs from a fixed seed. */
export const nextReviewRuns = 400
export const nextReviewSeed = 20261207

const stepsPerRun = 14

const maxChoice = 1_000_000

/** The indexes into `reviewEndings` (review-endings.ts) the openings use. */
const Endings = {
  Success: 0,
  ChangesF1: 1,
  ChangesF1F2: 2,
  NoBlock: 3,
  Crashed: 4,
  MaxTurns: 8,
} as const

/** The openings, by name; `none` first, the one a failing run shrinks to. */
const ReviewOpening = Schema.Literals([
  "none",
  "overruledCorrected",
  "gateThenPass",
  "sinceByGateClient",
  "partial",
  "noBlock",
  "unusableGate",
  "backedUpGate",
  "maxTurnsGate",
])

/** An opening's name. */
export type ReviewOpening = typeof ReviewOpening.Type

/** A review by the policy's gate client on `scope`. */
const gateBy = (
  policy: ReviewSchedule,
  scope: ReviewBy["scope"],
): ReviewBy => ({
  client: policy.gate,
  scope,
})

/** The steps each opening takes under `policy`, in order. */
const openingSteps = (
  policy: ReviewSchedule,
  opening: ReviewOpening,
): ReadonlyArray<string> => {
  const gate = reviewStepName(gateBy(policy, ReviewScopes.Whole), 0)
  const since = (ending: number) =>
    reviewStepName(gateBy(policy, ReviewScopes.SinceLast), ending)
  const whole = (ending: number) =>
    reviewStepName(gateBy(policy, ReviewScopes.Whole), ending)
  const steps: Record<ReviewOpening, ReadonlyArray<string>> = {
    none: [],
    overruledCorrected: [whole(Endings.ChangesF1), "overrule F1", "correct"],
    gateThenPass: [gate, since(Endings.Success)],
    sinceByGateClient: [
      whole(Endings.ChangesF1),
      "correct",
      since(Endings.Success),
    ],
    partial: [whole(Endings.ChangesF1F2), "overrule F1"],
    noBlock: [whole(Endings.NoBlock)],
    unusableGate: [
      whole(Endings.ChangesF1),
      "correct",
      since(Endings.Success),
      whole(Endings.Crashed),
      backUpStepName(Option.some(4)),
    ],
    backedUpGate: [
      gate,
      since(Endings.ChangesF1),
      backUpStepName(Option.some(2)),
    ],
    maxTurnsGate: [
      whole(Endings.ChangesF1),
      "correct",
      since(Endings.Success),
      whole(Endings.MaxTurns),
    ],
  }
  return steps[opening]
}

/** The step `choice` picks in `model`, by remainder, as gate-run.ts does. */
const stepPicked = (
  model: GateModel,
  choice: number,
): Option.Option<GateStepChoice> => {
  const groups = gateGroupsOf(model)
  const count = Math.max(1, groups.length)
  return Option.flatMap(Arr.get(groups, choice % count), (group) =>
    Arr.get(group, Math.floor(choice / count) % Math.max(1, group.length)),
  )
}

/** The step named `name` that `model` allows, if any. */
const stepNamed = (model: GateModel, name: string) =>
  Arr.findFirst(gateGroupsOf(model).flat(), (step) => step.name === name)

/** The steps the pickers take from `from`, in order. */
const runOf = <A>(
  picks: ReadonlyArray<A>,
  picked: (model: GateModel, pick: A) => Option.Option<GateStepChoice>,
  from: GateModel,
): ReadonlyArray<ReviewStep> => {
  const steps: Array<ReviewStep> = []
  let model = from
  for (const pick of picks) {
    const step = picked(model, pick)
    if (Option.isNone(step)) return steps
    const after = step.value.apply(model)
    steps.push({ before: model, name: step.value.name, after })
    model = after
  }
  return steps
}

/** The property's input. */
export interface ReviewInput {
  readonly policy: ReviewSchedule
  readonly opening: ReviewOpening
  readonly choices: ReadonlyArray<number>
}

/** The steps a run takes: the opening's, then the choices'. */
export const reviewRun = (input: ReviewInput): ReadonlyArray<ReviewStep> => {
  const initial = initialUnder(input.policy)
  const opened = runOf(
    openingSteps(input.policy, input.opening),
    stepNamed,
    initial,
  )
  const from = Option.match(Arr.last(opened), {
    onNone: () => initial,
    onSome: (step) => step.after,
  })
  return [...opened, ...runOf(input.choices, stepPicked, from)]
}

/** The fold's `nextReview` for `events`; none with no session open. */
export const foldedNextOf = (events: ReadonlyArray<ProjectEvent>) =>
  Option.map(
    openSessionOf(foldSession(events).state),
    (session) => session.nextReview,
  )

/** Whether `event` is one that can move what the schedule owes. */
const movesSchedule = Schema.is(
  Schema.Union([Finished, BackedUp, StepRetried, FindingOverruled]),
)

/**
 * Checks the fold at every prefix inside the step from `before` to
 * `after`, against the reference before the step until its first event that
 * can move the schedule and the reference after it from then on.
 */
const prefixesJudged = (
  policy: ReviewSchedule,
  step: ReviewStep,
  names: ReadonlyArray<string>,
) => {
  const kept = Arr.length(step.before.events)
  const appended = Arr.drop(step.after.events, kept)
  const moving = Arr.findFirstIndex(appended, movesSchedule)
  for (let length = 1; length < Arr.length(appended); length += 1) {
    const moved = Option.exists(moving, (at) => at < length)
    const model = moved ? step.after : step.before
    const prefix = Arr.take(step.after.events, kept + length)
    expect({ names, length, next: foldedNextOf(prefix) }).toEqual({
      names,
      length,
      next: Option.some(referenceNext(policy, model).next),
    })
  }
}

/**
 * Checks one generated run: its opening takes every step it names, and at
 * every event prefix the fold's `nextReview` equals the reference.
 */
export const reviewChecked = (input: ReviewInput) => {
  const steps = reviewRun(input)
  const named = openingSteps(input.policy, input.opening)
  expect(Arr.map(Arr.take(steps, named.length), (s) => s.name)).toEqual(named)
  expect(foldedNextOf(initialUnder(input.policy).events)).toEqual(
    Option.some(referenceNext(input.policy, initialUnder(input.policy)).next),
  )
  Arr.forEach(steps, (step, index) => {
    const names = Arr.map(Arr.take(steps, index + 1), (taken) => taken.name)
    prefixesJudged(input.policy, step, names)
    expect({ names, next: foldedNextOf(step.after.events) }).toEqual({
      names,
      next: Option.some(referenceNext(input.policy, step.after).next),
    })
  })
  return true
}

/** The property's input, as one arbitrary. */
export const reviewInputs = Arbitrary.all({
  policy: Arbitrary.schema(ReviewSchedule),
  opening: Arbitrary.schema(ReviewOpening),
  choices: Arbitrary.array(
    Arbitrary.schema(
      Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
    ),
    { minLength: 1, maxLength: stepsPerRun },
  ),
})
