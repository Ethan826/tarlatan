// The change lists against an oracle (dogfood-56, fact 8): for any history
// the commands can produce, generated over the current-tree model with
// undoing edits, reviews handed the session's tree and settling changes
// (settlement-history.ts), the fold's current change list after every
// step equals the list the generator recorded while it built the history,
// from contents alone, and the four claims of "Ruling 8: claims and
// limits" hold at every step (change-lists-claims.ts), with no settlement
// in force while the model holds a restore (R10 point 2). The fixed run is
// checked to reach an undoing edit, a settlement in force, one awaiting,
// one lapsed and one while a restore is pending, a review whose end was
// not kept and one whose end moved, and a usable edit whose end was not
// kept, a point with an unknown tree and an empty list (R4). Each
// settlement is one ruling 7 accepts (review my7pzfyl-g3mm42 F2); the
// fixed histories of facts 6 and 7 are in change-lists-fixed.test.ts, and
// dogfood-55's histories with settling changes in
// settle-elsewhere-property.test.ts. Counterexamples: a rule right only
// without retries, back-ups or undoing; a settlement in force on a tree no
// review saw; a settlement the command would refuse.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Effect, MutableHashSet } from "effect"
import { Covered, stepChecked } from "./change-lists-claims.ts"
import { choicesArbitrary } from "./session-line-launch-checks.ts"
import { settlementHistoryOf } from "./settlement-history.ts"

/** The fixed run's sequences and seed. */
const listRuns = 60
const listSeed = 20261228

/** Long enough for the fold of every step, as the tree property allows. */
const listTimeoutMillis = 60_000

/** Checks one generated history at every step; returns what it reached. */
const listsChecked = (choices: ReadonlyArray<number>) =>
  new Set(settlementHistoryOf(choices).steps.flatMap(stepChecked))

/**
 * The kinds the property's fixed run does not reach: the same input,
 * runs and seed, run again recording into a set this run owns.
 */
const missedOverFixedRun = Effect.gen(function* () {
  const reached = MutableHashSet.empty<string>()
  yield* Arbitrary.checkEffect(
    Arbitrary.all({ choices: choicesArbitrary }),
    ({ choices }) => {
      listsChecked(choices).forEach((kind) => {
        MutableHashSet.add(reached, kind)
      })
      return true
    },
    { runs: listRuns, seed: listSeed },
  )
  return Object.values(Covered).filter(
    (kind) => !MutableHashSet.has(reached, kind),
  )
})

describe("the change lists against the generator's oracle", () => {
  it.prop(
    "equal the oracle's lists after every step, and the four claims hold",
    { choices: choicesArbitrary },
    ({ choices }) => {
      listsChecked(choices)
      return true
    },
    {
      arbitrary: { runs: listRuns, seed: listSeed },
      timeout: listTimeoutMillis,
    },
  )

  it.effect(
    "reach, over the property's fixed run, every kind it must cover",
    () =>
      Effect.map(missedOverFixedRun, (missed) => {
        expect(missed).toEqual([])
      }),
    listTimeoutMillis,
  )
})
