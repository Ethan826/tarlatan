// The check gate over generated sequences (design section 8.2; dogfood-27
// ruling 1, the task's property row): implements, reviews, corrections,
// overrules, changes, back-ups and retries from the standing gate's model,
// with checks of every outcome and waivers inserted between the steps, on
// the current tree or another, by this session or another. At every
// boundary, where every other rule admits the command, `review` and `close
// --finished` run exactly when the test's reference (P2) finds a completed
// check or a waiver of the session on the current tree; elsewhere
// `CheckRequired` is among the reasons exactly when a session is open, its
// tree is known and the reference finds none, whatever the command's state
// (correction finding F1); and the gate
// changes no other reason. A check of tree A never satisfies tree B (P4).
// The fixed run must cover every outcome, a waiver, another session's
// check and waiver, a restore to a checked tree, two trees, and each
// command both gated and let through. Mutation witnesses: the review gate
// dropped, the close gate dropped, `NotRun` accepted, the tree ignored, the
// session ignored.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  checkCoverageOfFixedRun,
  checkedRun,
  checkInput,
} from "./check-gate-judge.ts"
import { checkRuns, checkSeed } from "./check-gate-run.ts"

// Each run folds every boundary's log twice over a few dozen events; the
// standing gate's property, of the same size, keeps the same limit.
const checkPropertyTimeoutMillis = 60_000

describe("the check gate over generated sequences (P2, P4)", () => {
  it.prop(
    "admits review and close exactly where the reference finds a check",
    checkInput,
    ({ restoring, choices, inserts }) => {
      checkedRun(restoring, choices, inserts)
      return true
    },
    {
      arbitrary: { runs: checkRuns, seed: checkSeed },
      timeout: checkPropertyTimeoutMillis,
    },
  )

  it.effect(
    "covers, over the property's fixed run, each case",
    () =>
      Effect.map(checkCoverageOfFixedRun, ({ result, missing }) => {
        expect(result).toEqual({ _tag: "Passed", runs: checkRuns, discards: 0 })
        expect(missing).toEqual([])
      }),
    checkPropertyTimeoutMillis,
  )
})
