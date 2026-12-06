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

describe("the current tree against the session model", () => {
  it.prop(
    "matches the model's current tree after every action, none where the " +
      "state shows none",
    { choices: choicesArbitrary },
    ({ choices }) => treeChecked(choices),
    { arbitrary: { runs: treeRuns, seed: treeSeed } },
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
