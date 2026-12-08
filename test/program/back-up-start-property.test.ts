// C9's property test (dogfood-25 owner ruling 4; design section 5, P6):
// over generated sessions of implementations, reviews and corrections
// ending usable, unusable or rate-limited, logged changes and back-ups to
// every target kind, some held and run again, the tree a back-up restores
// is the last attempt's `KeptAtStart` exactly when the target is that
// attempt's parent on the current line (its own tree when no start was
// kept), and the target's own tree otherwise; `next`'s lookup and status's
// `noKeptBackUpTree` agree at every step (back-up-start-run.ts). A restore
// keyed on the target's role rather than its position fails here. The fixed
// run must cover each case in `StartCoverage`. The callers themselves are
// checked at every prefix too (back-up-start-callers.ts; finding F4 of
// review mxdipt2p-ex8mkr): `next`'s checks and verdict, status's field as
// status builds it and the request `back-up` would run for, held prefixes
// among them.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect, MutableHashSet } from "effect"
import { statusObserved } from "../../src/program/status.ts"
import {
  checked,
  runOf,
  StartCoverage,
  startChoices,
  startRuns,
  startSeed,
} from "./back-up-start-run.ts"
import {
  type Callers,
  callersChecked,
  type CallersSeen,
} from "./back-up-start-callers.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

// The runs fold every step's log, which grows with the run; the limit
// leaves room for the full suite's load, as the gate property's does.
const startPropertyTimeoutMillis = 60_000

/**
 * The runs of the callers' check: fewer than the property's, since each
 * prefix folds the log once per caller and target.
 */
const callerRuns = 100

/** Every model a run of `choices` takes, checked through the callers. */
const callersOverRun =
  (callers: Callers, seen: Array<CallersSeen>) =>
  ({ choices }: { readonly choices: ReadonlyArray<number> }) => {
    Arr.forEach(runOf(choices), (step) => {
      seen.push(callersChecked(callers, step.model))
    })
    return true
  }

/**
 * The callers' check over the fixed run, with one status read for the
 * observations the model's log does not decide; it must see a held
 * prefix, a target refused for its tree, an allowed back-up and, since
 * dogfood-26 (ruling 9), a held request whose tree differs from a fresh
 * lookup.
 */
const callersAgree = (harness: Harness) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(harness.status)
    const seen: Array<CallersSeen> = []
    const result = yield* Arbitrary.checkEffect(
      Arbitrary.all({ choices: startChoices }),
      callersOverRun({ context: harness.context, observed }, seen),
      { runs: callerRuns, seed: startSeed },
    )
    expect(result).toEqual({ _tag: "Passed", runs: callerRuns, discards: 0 })
    expect([
      Arr.some(seen, (prefix) => prefix.held),
      Arr.some(seen, (prefix) => prefix.refusedNoKeptTree),
      Arr.some(seen, (prefix) => !prefix.held && prefix.allowed),
      Arr.some(seen, (prefix) => prefix.heldDiffers),
    ]).toEqual([true, true, true, true])
  })

/** What the fixed run covers, run again into a set this run owns. */
const coverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<string>()
  const result = yield* Arbitrary.checkEffect(
    Arbitrary.all({ choices: startChoices }),
    ({ choices }) => {
      const kinds = Arr.flatMap(runOf(choices), (step) => step.covers)
      Arr.forEach(kinds, (kind) => MutableHashSet.add(covered, kind))
      return true
    },
    { runs: startRuns, seed: startSeed },
  )
  const missing = Arr.filter(
    Object.values(StartCoverage),
    (kind) => !MutableHashSet.has(covered, kind),
  )
  return { result, missing }
})

describe("the back-up to a step's start, generated (C9)", () => {
  it.prop(
    "restores the last attempt's start exactly for its parent, and the " +
      "lookups agree",
    { choices: startChoices },
    ({ choices }) => {
      Arr.forEach(runOf(choices), (step) => {
        checked(step.model)
      })
      return true
    },
    {
      arbitrary: { runs: startRuns, seed: startSeed },
      timeout: startPropertyTimeoutMillis,
    },
  )

  it.effect(
    "next's checks and verdict, status's noKeptBackUpTree and the " +
      "command's request agree with the model at every prefix",
    () => withHarness({ repository: true }, callersAgree),
    startPropertyTimeoutMillis,
  )

  it.effect(
    "covers, over the property's fixed run, each case",
    () =>
      Effect.map(coverageOfFixedRun, ({ result, missing }) => {
        expect(result).toEqual({
          _tag: "Passed",
          runs: startRuns,
          discards: 0,
        })
        expect(missing).toEqual([])
      }),
    startPropertyTimeoutMillis,
  )
})
