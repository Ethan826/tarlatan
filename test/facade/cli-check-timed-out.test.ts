// A check whose command passes its limit, through the CLI's `main` over the
// production composition with the real holder under the Node on PATH
// (dogfood-35 rulings 1 and 5): `tl check` prints one document with the
// read outcome `NotRun(TimedOut)` and the entry's own `TimedOut`, and exits
// 0 as for any `NotRun`; `review` then exits 1 with `CheckRequired` naming
// the checked tree and stdout empty; `tl check` without `--again`, under a
// configuration whose command passes, is admitted and lets review run; on
// a separate path `tl check waive` is admitted and lets review run. The
// gate of an otherwise eligible `close --finished`, with `next`, is in
// cli-check-timed-out-close.test.ts. New behavior, failing on the base,
// which prints `Failed` and lets review launch. Counterexamples: the
// timed-out check satisfying the gate; `Failed` printed.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import {
  type Layout,
  withLayout,
} from "../program/production-harness-layout.ts"
import { openedSession, succeeded } from "../program/production-harness-run.ts"
import {
  checkPassing,
  checkTimingOut,
  configured,
  requiredBy,
  slowChecks,
  withNode,
} from "./cli-check-timed-out-fixtures.ts"

/** The review, Codex's whole one, which must not launch until checked. */
const reviewWords = ["review", "--waive", "--attest"]

/**
 * Opens a session with the slow command configured, implements and runs
 * `tl check`, which times out; returns the checked tree.
 */
const timedOutCheck = (layout: Layout) =>
  Effect.gen(function* () {
    yield* configured(layout, slowChecks)
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    const result = yield* checkTimingOut(layout)
    return result.tree
  })

const gatedUntilCheck = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const tree = yield* timedOutCheck(layout)
      yield* requiredBy(layout, reviewWords, tree)
      const later = yield* checkPassing(layout)
      expect(later.tree).toBe(tree)
      yield* succeeded(layout, reviewWords, withHome(layout))
    }),
  )

const gatedUntilWaiver = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const tree = yield* timedOutCheck(layout)
      yield* requiredBy(layout, reviewWords, tree)
      yield* succeeded(
        layout,
        ["check", "waive", "--note", "the verify run is too slow"],
        withNode(layout),
      )
      yield* succeeded(layout, reviewWords, withHome(layout))
    }),
  )

// The check's holder runs on the real clock, so these are live.
describe("a timed-out check through the CLI (dogfood-35)", () => {
  it.live(
    "prints NotRun(TimedOut), gates review until a later check",
    gatedUntilCheck,
    endToEndMillis,
  )
  it.live(
    "gates review until tl check waive, which it admits",
    gatedUntilWaiver,
    endToEndMillis,
  )
})
