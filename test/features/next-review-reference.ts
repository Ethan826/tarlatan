// The reference for `nextReview` (dogfood-24 owner ruling 5), written from
// the design's five rules over the gate model's own ancestry and outcomes
// (gate-model.ts), apart from src/features: it reads the model's current
// line, its attempts' recorded clients, scopes, outcomes, findings and
// overrules, and never production's gate or last-review helpers. It also
// names which rule decided, for the coverage the property needs.
import { Array as Arr, Option } from "effect"
import { PolicyRecorded } from "../../src/domain/events.ts"
import type { ReviewSchedule } from "../../src/domain/client-policy.ts"
import {
  type NextReview,
  NoReviewOwed,
  ReviewDue,
} from "../../src/domain/next-review.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import {
  finishedUsable,
  type GateAttempt,
  type GateModel,
  lineOf,
  passes,
} from "./gate-model.ts"
import { gateInitial } from "./gate-step-groups.ts"
import { sessionId } from "./session-fixtures.ts"

/** Which of the design's five rules decided. */
export type RuleNumber = 1 | 2 | 3 | 4 | 5

/** The reference's answer and the rule that gave it. */
export interface Reference {
  readonly rule: RuleNumber
  readonly next: NextReview
  /** The last usable review on the line, if any. */
  readonly last: Option.Option<GateAttempt>
  /** The standing gate review, if any. */
  readonly gate: Option.Option<GateAttempt>
}

/** Whether review `a` is by the policy's gate client on the whole tree. */
const isGateUnder = (policy: ReviewSchedule, a: GateAttempt) =>
  a.role === Roles.Reviewer &&
  Option.exists(
    a.by,
    (by) => by.client === policy.gate && by.scope === ReviewScopes.Whole,
  )

/** Whether attempt `a` is a correction that finished usable. */
const isCorrected = (a: GateAttempt) =>
  a.role === Roles.Corrector && finishedUsable(a)

/**
 * The standing gate under `policy`, in the model's words: the latest gate
 * review on the line that passes and has no usable correction after it.
 */
export const gateUnder = (
  policy: ReviewSchedule,
  model: GateModel,
): Option.Option<GateAttempt> => {
  const line = lineOf(model)
  const standing = line.filter(
    (a, index) =>
      isGateUnder(policy, a) &&
      passes(a) &&
      !line.slice(index + 1).some(isCorrected),
  )
  return Arr.last(standing)
}

/** The rules' answer for `policy` on the model's current line. */
export const referenceNext = (
  policy: ReviewSchedule,
  model: GateModel,
): Reference => {
  const line = lineOf(model)
  const gate = gateUnder(policy, model)
  const lastIndex = Arr.findLastIndex(
    line,
    (a) => a.role === Roles.Reviewer && finishedUsable(a),
  )
  const between = new ReviewDue({
    client: policy.between,
    scope: policy.betweenScope,
    gateOwed: false,
  })
  if (Option.isNone(lastIndex)) {
    const first = { client: policy.first, scope: ReviewScopes.Whole }
    const next = new ReviewDue({ ...first, gateOwed: false })
    return { rule: 1, next, last: Option.none(), gate }
  }
  const last = line[lastIndex.value]
  const after = line.slice(lastIndex.value + 1)
  const found = { last: Option.fromNullishOr(last), gate }
  if (after.some(isCorrected)) return { rule: 2, next: between, ...found }
  if (last !== undefined && passes(last))
    return Option.isSome(gate)
      ? { rule: 3, next: new NoReviewOwed(), ...found }
      : {
          rule: 4,
          next: new ReviewDue({
            client: policy.gate,
            scope: ReviewScopes.Whole,
            gateOwed: true,
          }),
          ...found,
        }
  return { rule: 5, next: between, ...found }
}

/** `PolicyRecorded` for the fixtures' session under `review`. */
export const recordedUnder = (review: ReviewSchedule) =>
  new PolicyRecorded({
    sessionId,
    policy: { ...defaultSourcedPolicy.policy, review },
    sources: defaultSourcedPolicy.sources,
  })

/** `events` with `PolicyRecorded` right after their `SessionOpened`. */
const withPolicy = (
  events: ReadonlyArray<ProjectEvent>,
  review: ReviewSchedule,
): ReadonlyArray<ProjectEvent> => [
  ...Arr.take(events, 1),
  recordedUnder(review),
  ...Arr.drop(events, 1),
]

/** The gate model's opening, a session opened under `review`. */
export const initialUnder = (review: ReviewSchedule): GateModel => ({
  ...gateInitial,
  events: withPolicy(gateInitial.events, review),
})
