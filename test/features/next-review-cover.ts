// What the `nextReview` property must witness (dogfood-24 owner ruling 5,
// the task's coverage list): each rule at a prefix where the answer depends
// on it, and the named shapes. A run that never reached one would pass
// without testing the rule it breaks.
import {
  Arbitrary,
  Array as Arr,
  Effect,
  MutableHashSet,
  Option,
  Schema,
} from "effect"
import type { ReviewSchedule } from "../../src/domain/client-policy.ts"
import { MaxTurns } from "../../src/domain/outcomes.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  attemptOf,
  finishedUsable,
  type GateAttempt,
  type GateModel,
  passes,
} from "./gate-model.ts"
import { type Reference, referenceNext } from "./next-review-reference.ts"
import {
  nextReviewRuns,
  nextReviewSeed,
  type ReviewInput,
  reviewInputs,
  reviewRun,
  type ReviewStep,
} from "./next-review-run.ts"

/** What the generated run must witness at least once. */
export const ReviewCovered = {
  Rule1: "rule 1: no usable review on the line",
  Rule2AfterPass:
    "rule 2 after a review that passed with every finding overruled, " +
    "where the gate would differ",
  Rule3GateEarlier: "rule 3 with the standing gate earlier than the last",
  Rule4SinceByGate: "rule 4 after a since-last review by the gate client",
  Rule5Partial: "rule 5 after a partial overrule",
  Rule5NoBlock: "rule 5 after a review with no findings block",
  UnusableGate: "an unusable gate review leaving the gate owed",
  MaxTurnsGate: "a gate review ended at max turns leaving the gate owed",
  UnusableGateBackedUp: "the gate still owed after a back-up past one",
  BackedUpPassingGate: "a back-up to a passing gate review, which stands",
} as const

/** Whether review `a` is by the gate client with `scope`. */
const byGate = (policy: ReviewSchedule, a: GateAttempt, scope: string) =>
  a.role === Roles.Reviewer &&
  Option.exists(a.by, (by) => by.client === policy.gate && by.scope === scope)

/** Whether the between review differs from the gate review. */
const betweenDiffers = (policy: ReviewSchedule) =>
  policy.between !== policy.gate || policy.betweenScope !== ReviewScopes.Whole

/** The attempt at the model's position, if any. */
const atPosition = (model: GateModel) =>
  Option.flatMap(model.position, (n) => attemptOf(model, n))

/** `kind` when `holds`, else nothing. */
const when = (holds: boolean, kind: string): ReadonlyArray<string> =>
  holds ? [kind] : []

/** What the reference's answer itself witnesses. */
const ruleCovers = (
  policy: ReviewSchedule,
  found: Reference,
): ReadonlyArray<string> =>
  Option.match(found.last, {
    onNone: () => when(found.rule === 1, ReviewCovered.Rule1),
    onSome: (last) => lastCovers(policy, found, last),
  })

/** What the answer witnesses about the last usable review `last`. */
const lastCovers = (
  policy: ReviewSchedule,
  found: Reference,
  last: GateAttempt,
): ReadonlyArray<string> => {
  const gateEarlier = Option.exists(found.gate, (gate) => gate.n !== last.n)
  const sinceByGate = byGate(policy, last, ReviewScopes.SinceLast)
  const afterPass = passes(last) && betweenDiffers(policy)
  return [
    ...when(found.rule === 2 && afterPass, ReviewCovered.Rule2AfterPass),
    ...when(found.rule === 3 && gateEarlier, ReviewCovered.Rule3GateEarlier),
    ...when(found.rule === 4 && sinceByGate, ReviewCovered.Rule4SinceByGate),
    ...when(
      found.rule === 5 && last.overruled.length > 0,
      ReviewCovered.Rule5Partial,
    ),
    ...when(
      found.rule === 5 && Option.isNone(last.findings),
      ReviewCovered.Rule5NoBlock,
    ),
  ]
}

/** Whether `a` is an unusable gate review. */
const unusableGate = (policy: ReviewSchedule, a: GateAttempt) =>
  byGate(policy, a, ReviewScopes.Whole) &&
  Option.isSome(a.outcome) &&
  !finishedUsable(a)

/** Whether `a` is a passing gate review. */
const passingGate = (policy: ReviewSchedule, a: GateAttempt) =>
  byGate(policy, a, ReviewScopes.Whole) && passes(a)

/** Whether an outcome is the max-turns ending. */
const isMaxTurns = Schema.is(MaxTurns)

/** What a step's own shape witnesses with the answer after it. */
const stepCovers = (
  policy: ReviewSchedule,
  step: ReviewStep,
  found: Reference,
): ReadonlyArray<string> => {
  const backUp = step.name.startsWith("back-up")
  const unusableBefore = Option.exists(atPosition(step.before), (a) =>
    unusableGate(policy, a),
  )
  const unusableAfter = Option.exists(atPosition(step.after), (a) =>
    unusableGate(policy, a),
  )
  const passingAfter = Option.exists(atPosition(step.after), (a) =>
    passingGate(policy, a),
  )
  const maxTurnsAfter = Option.exists(
    atPosition(step.after),
    (a) => unusableGate(policy, a) && Option.exists(a.outcome, isMaxTurns),
  )
  const owed = found.rule === 4
  return [
    ...when(!backUp && owed && unusableAfter, ReviewCovered.UnusableGate),
    ...when(!backUp && owed && maxTurnsAfter, ReviewCovered.MaxTurnsGate),
    ...when(
      backUp && owed && unusableBefore,
      ReviewCovered.UnusableGateBackedUp,
    ),
    ...when(
      backUp && found.rule === 3 && passingAfter,
      ReviewCovered.BackedUpPassingGate,
    ),
  ]
}

/** What one step witnesses under `policy`. */
const coveredBy = (policy: ReviewSchedule, step: ReviewStep) => {
  const found = referenceNext(policy, step.after)
  return [...ruleCovers(policy, found), ...stepCovers(policy, step, found)]
}

/** What one run witnesses. */
const coveredAlong = (input: ReviewInput) =>
  Arr.flatMap(reviewRun(input), (step) => coveredBy(input.policy, step))

/**
 * What the fixed run covers: the same input, runs and seed as the
 * property, run again recording into a set this run owns.
 */
export const reviewCoverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<string>()
  const result = yield* Arbitrary.checkEffect(
    reviewInputs,
    (input) => {
      Arr.forEach(coveredAlong(input), (kind) => {
        MutableHashSet.add(covered, kind)
      })
      return true
    },
    { runs: nextReviewRuns, seed: nextReviewSeed },
  )
  const missing = Arr.filter(
    Object.values(ReviewCovered),
    (kind) => !MutableHashSet.has(covered, kind),
  )
  return { result, missing }
})
