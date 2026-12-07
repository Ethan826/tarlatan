// The current tree over generated sessions (dogfood-22 owner ruling 4, the
// task's test row F7). The session model of session-model-*.ts, wrapped
// with the tree it expects to be current (session-model-tree.ts), runs
// generated owner actions, `tl change` among them, launches whose end is
// kept, not kept or moved while they ran, and hand-built completions with
// no or another request held; after every action the fold's current tree
// must equal the model's in `OpenNoAttempt` and a usable
// `AwaitingHandoff`, and be none elsewhere. A fold that lets a review move
// the tree, reads a superseded end, guesses a restore's tree or lets a
// later event mask a bad step shows a tree the model does not.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { choicesArbitrary } from "./session-line-launch-checks.ts"
import {
  treeChecked,
  treeCoverageOfFixedRun,
  treeRuns,
  treeSeed,
} from "./session-model-tree-run.ts"

// The runs fold every event prefix of their sessions. Run alone they take
// about 1.6 s; under the full suite on Linux CI they took 5.0 s before
// dogfood-25 and timed out at Vitest's 5 s default after it (CI run
// 47898250447, 8.5 s). The limit leaves room for that load, as
// `gatePropertyTimeoutMillis` does for the standing gate's property; a
// pass that comes close to it calls for a look at the cost per prefix.
const treePropertyTimeoutMillis = 60_000

describe("the current tree against the session model", () => {
  it.prop(
    "matches the model's current tree after every action, none where the " +
      "state shows none",
    { choices: choicesArbitrary },
    ({ choices }) => treeChecked(choices),
    {
      arbitrary: { runs: treeRuns, seed: treeSeed },
      timeout: treePropertyTimeoutMillis,
    },
  )

  // A run that never reached these steps would pass without testing the
  // rule they break; this test regenerates the property's sequences itself,
  // so it holds when run alone.
  it.effect(
    "covers, over the property's fixed run, every kind in TreeCoverage",
    () =>
      Effect.map(treeCoverageOfFixedRun, ({ result, missing }) => {
        expect(result).toEqual({ _tag: "Passed", runs: treeRuns, discards: 0 })
        expect(missing).toEqual([])
      }),
  )
})
