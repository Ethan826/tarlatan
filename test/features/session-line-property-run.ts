// Fixed runs of the session-line property: the coverage of a fixed run, the
// kinds of action it misses, fixed logs of an implementation and its reviews
// and corrections, and a long chain of attempts.
import {
  Effect,
  MutableHashSet,
  Arbitrary,
  Array as Arr,
  Record as Rec,
  Option,
} from "effect"
import { type Covered, Coverage } from "./session-model-state.ts"
import { openBatch } from "./line-kept-trees.ts"
import { attempt } from "./line-batches.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Success, ChangesRequested } from "../../src/domain/outcomes.ts"
import {
  coveredBy,
  propertyInput,
  runs,
  seed,
} from "./session-line-launch-checks.ts"
import { run } from "./session-line-step-checks.ts"

/**
 * What the property's fixed run covers: the same input, runs and seed as
 * the property, checked again here with a property that only records what
 * each sequence covers into a set this run owns, so the result does not
 * depend on the order or the filter the tests run under (task review
 * finding F5).
 */
export const coverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<Covered>()
  const result = yield* Arbitrary.checkEffect(
    propertyInput,
    recordingInto(covered),
    { runs, seed },
  )
  return { result, covered }
})

/** The kinds of action in {@link Coverage} that `covered` lacks. */
export const missingFrom = (covered: MutableHashSet.MutableHashSet<Covered>) =>
  Arr.filter(Rec.values(Coverage), (kind) => !MutableHashSet.has(covered, kind))

/**
 * A property that adds what each sequence's actions cover to `covered`, and
 * always holds.
 */
const recordingInto =
  (covered: MutableHashSet.MutableHashSet<Covered>) =>
  ({ choices }: { readonly choices: ReadonlyArray<number> }) => {
    Arr.forEach(coveredBy(run(choices)), (kind) =>
      MutableHashSet.add(covered, kind),
    )
    return true
  }

export const implemented = [
  ...openBatch,
  ...attempt(1, Roles.Implementer, Option.none(), new Success()),
]

export const firstReview = [
  ...implemented,
  ...attempt(2, Roles.Reviewer, Option.some(1), new ChangesRequested()),
]

export const firstCorrection = [
  ...firstReview,
  ...attempt(3, Roles.Corrector, Option.some(2), new Success()),
]

export const secondReview = [
  ...firstCorrection,
  ...attempt(4, Roles.Reviewer, Option.some(3), new ChangesRequested()),
]

const secondCorrection = [
  ...secondReview,
  ...attempt(5, Roles.Corrector, Option.some(4), new Success()),
]

export const thirdReview = [
  ...secondCorrection,
  ...attempt(6, Roles.Reviewer, Option.some(5), new ChangesRequested()),
]

/** The length of the unbranched chain the report is timed over. */
export const longChain = 2_000
