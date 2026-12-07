// The standing-gate property's run (dogfood-23 owner ruling 2, the task's
// "Stands, generated" row; correction finding F4): the run a generated
// choice sequence takes through the steps of gate-step-groups.ts, the check
// of the fold against the reference at every event prefix, and what the
// property's fixed run covers. A run starts with one of the openings below,
// named steps, then takes the generated choices; each choice picks a group,
// then a step in it, so shrinking a failing sequence shrinks the steps it
// names, and the opening shrinks to none.
//
// The openings exist for coverage (dogfood-23 ruling R6). A remainder walk
// reaches a standing gate followed by a passing Claude review, or by a
// correction, only by a few picks in a row out of dozens, and the generated
// integers start small and grow with the run, so the fixed run missed both.
// Each opening reaches one required case in its own steps; the opening is
// drawn uniformly from five, so 400 runs draw each of them, and the walk after
// it keeps the generated variety. Every opening step is checked at every
// prefix like any other.
import { expect } from "@effect/vitest"
import {
  Arbitrary,
  Array as Arr,
  Effect,
  MutableHashSet,
  Option,
  Schema,
} from "effect"
import { claudeSince, claudeWhole, codexWhole } from "./gate-fixtures.ts"
import {
  Covered,
  coveredBy,
  foldedGateOf,
  prefixesJudged,
  referenceOpId,
} from "./gate-prefix.ts"
import { type GateModel } from "./gate-model.ts"
import {
  backUpStepName,
  gateGroupsOf,
  gateInitial,
  type GateStepChoice,
  reviewStepName,
} from "./gate-step-groups.ts"

/** One step of a run: the model before, the step's name, the model after. */
export interface GateStep {
  readonly before: GateModel
  readonly name: string
  readonly after: GateModel
}

/**
 * The property's fixed run: 400 runs from a fixed seed, each an opening of
 * at most three steps and then at most 14 generated steps, as the seeded
 * loop it replaces ran.
 */
export const gateRuns = 400

export const gateSeed = 20261206

const stepsPerRun = 14

/** The largest choice; a choice picks a group, then a step, by remainder. */
const maxChoice = 1_000_000

/**
 * The step `choice` picks in `model`: the group at its remainder by the
 * group count, then the step at the quotient's remainder by the group's
 * size; none when the model allows nothing.
 */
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

/** The indexes into `reviewEndings` (gate-model.ts) the openings use. */
const Endings = { Success: 0, ChangesF1: 1, Crashed: 4 } as const

/** The gate review: Codex on the whole tree, succeeding. */
const gateReview = reviewStepName(codexWhole, Endings.Success)

/** The openings, by name: the steps each takes, in order. */
const openings: Readonly<Record<GateOpening, ReadonlyArray<string>>> = {
  none: [],
  claudePass: [gateReview, reviewStepName(claudeSince, Endings.Success)],
  correction: [
    gateReview,
    reviewStepName(claudeWhole, Endings.ChangesF1),
    "correct",
  ],
  backUpPast: [gateReview, backUpStepName(Option.none())],
  crashAfter: [gateReview, reviewStepName(codexWhole, Endings.Crashed)],
}

/** An opening's name; `none` first, the one a failing run shrinks to. */
const GateOpening = Schema.Literals([
  "none",
  "claudePass",
  "correction",
  "backUpPast",
  "crashAfter",
])

/** An opening's name. */
export type GateOpening = typeof GateOpening.Type

/** The step named `name` that `model` allows, if any. */
const stepNamed = (
  model: GateModel,
  name: string,
): Option.Option<GateStepChoice> =>
  Arr.findFirst(gateGroupsOf(model).flat(), (step) => step.name === name)

/** The steps the pickers take from the initial model, in order. */
const runOf = <A>(
  picks: ReadonlyArray<A>,
  picked: (model: GateModel, pick: A) => Option.Option<GateStepChoice>,
  from: GateModel,
): ReadonlyArray<GateStep> => {
  const steps: Array<GateStep> = []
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

/** The model after `steps`, or `from` when there are none. */
const lastModel = (steps: ReadonlyArray<GateStep>, from: GateModel) =>
  Option.match(Arr.last(steps), {
    onNone: () => from,
    onSome: (step) => step.after,
  })

/**
 * The steps a run takes from the initial model: the opening's named steps,
 * then the steps the choices pick.
 */
export const gateRun = (
  opening: GateOpening,
  choices: ReadonlyArray<number>,
): ReadonlyArray<GateStep> => {
  const opened = runOf(openings[opening], stepNamed, gateInitial)
  const from = lastModel(opened, gateInitial)
  return [...opened, ...runOf(choices, stepPicked, from)]
}

/**
 * Checks one generated run: its opening takes every step it names, and at
 * every event prefix inside each step (gate-prefix.ts) and after it, the
 * fold's standing gate equals the reference.
 */
export const gateChecked = (
  opening: GateOpening,
  choices: ReadonlyArray<number>,
) => {
  const steps = gateRun(opening, choices)
  const named = openings[opening]
  expect(Arr.map(Arr.take(steps, named.length), (s) => s.name)).toEqual(named)
  Arr.forEach(steps, (step, index) => {
    const names = Arr.map(Arr.take(steps, index + 1), (taken) => taken.name)
    prefixesJudged(step.before, step.after, names)
    expect({ names, gate: foldedGateOf(step.after.events) }).toEqual({
      names,
      gate: referenceOpId(step.after),
    })
  })
  return true
}

/** The property's input, as `it.prop` builds it from `{ choices }`. */
export const gateChoices = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
  ),
  { minLength: 1, maxLength: stepsPerRun },
)

/** The property's opening, drawn uniformly from the five. */
export const gateOpenings = Arbitrary.schema(GateOpening)

/** The property's input as one arbitrary, for the coverage run. */
const gateInput = Arbitrary.all({
  opening: gateOpenings,
  choices: gateChoices,
})

/** What the steps of one run cover. */
const coveredAlong = (opening: GateOpening, choices: ReadonlyArray<number>) =>
  Arr.flatMap(gateRun(opening, choices), (step) =>
    coveredBy(step.before, step.after, step.name),
  )

/**
 * What the fixed run covers: the same input, runs and seed as the
 * property, run again recording into a set this run owns.
 */
export const gateCoverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<string>()
  const result = yield* Arbitrary.checkEffect(
    gateInput,
    ({ opening, choices }) => {
      Arr.forEach(coveredAlong(opening, choices), (kind) => {
        MutableHashSet.add(covered, kind)
      })
      return true
    },
    { runs: gateRuns, seed: gateSeed },
  )
  const missing = Arr.filter(
    Object.values(Covered),
    (kind) => !MutableHashSet.has(covered, kind),
  )
  return { result, missing }
})
