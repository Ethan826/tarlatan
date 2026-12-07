// `nextReview` over generated policies and lines (dogfood-24 owner ruling
// 5, the task's "nextReview, generated" row): policies over {codex,
// claude}^3 x {whole, since-last}, among them ones whose between and gate
// clients differ; reviews by both clients and scopes with every ending,
// asked-for-changes with no findings and max turns included, and a gate
// review ended at max turns witnessed leaving the gate owed; overrules,
// corrections,
// logged changes, back-ups and retries. At every event prefix the fold's
// `nextReview` equals a reference written from the design's five rules over
// the model's own ancestry and outcomes (next-review-reference.ts). The
// fixed run must witness each rule where the answer depends on it
// (next-review-cover.ts). Counterexamples it must not pass: reading the
// last review only; rule 2 folded into rule 4; a fixed policy.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { reviewCoverageOfFixedRun } from "./next-review-cover.ts"
import {
  nextReviewRuns,
  nextReviewSeed,
  reviewChecked,
  reviewInputs,
} from "./next-review-run.ts"

// As for the standing gate's property (standing-gate-property.test.ts): the
// runs fold every event prefix, and the limit leaves room for the full
// suite's load.
const propertyTimeoutMillis = 60_000

describe("nextReview over generated policies and lines", () => {
  it.prop(
    "equals the reference at every prefix",
    { input: reviewInputs },
    ({ input }) => reviewChecked(input),
    {
      arbitrary: { runs: nextReviewRuns, seed: nextReviewSeed },
      timeout: propertyTimeoutMillis,
    },
  )

  it.effect(
    "covers, over the property's fixed run, each rule and shape",
    () =>
      Effect.map(reviewCoverageOfFixedRun, ({ result, missing }) => {
        expect(result).toEqual({
          _tag: "Passed",
          runs: nextReviewRuns,
          discards: 0,
        })
        expect(missing).toEqual([])
      }),
    propertyTimeoutMillis,
  )
})
