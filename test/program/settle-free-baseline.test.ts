// Dogfood-56 fact 13: for a log with no `FindingSettled`, the briefs and
// the output of `status`, `next --json` and `tl account --json` equal what
// commit db77695, the session's base, gave the same scenarios
// (settle-free-scenarios.ts), byte for byte, their run-specific values
// written as placeholders (settle-free-golden.ts). One log is at format 6,
// with an overrule elsewhere. Counterexample: a key or a line added for
// every finding. With TL_SETTLE_FREE_GOLDEN_OUT set, run in a checkout of
// db77695 (the command is in settle-free-golden.ts), it first writes the
// golden from that checkout. Until the coordinator writes the golden, each
// comparison fails naming it.
//
// Ruling 12 adds "0 settled" to the count of dispositions, after
// "overruled", so the text of `next` differs from the base commit's there
// alone. When comparing (not when generating), each golden `next` text has
// that count inserted, exactly once, which the test asserts; every other
// byte is compared as it is.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  goldenOutput,
  writeGoldenOutput,
  writingTo,
} from "./settle-free-golden.ts"
import {
  type OutputScenario,
  settleFreeScenarios,
} from "./settle-free-scenarios.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** The end of the count's "overruled" part, which "settled" follows. */
const overruledCount = / overruled; /g

/** The golden `next` text with ruling 12's count, inserted exactly once. */
const withSettledCount = (golden: string) => {
  expect(golden.match(overruledCount)).toHaveLength(1)
  return golden.replace(overruledCount, " overruled; 0 settled; ")
}

/** What `scenario` has to give: the golden, with ruling 12's count or not. */
const expectedOutput = (scenario: OutputScenario) =>
  Option.isNone(writingTo) && scenario.key.endsWith("-next-text")
    ? withSettledCount(goldenOutput(scenario.key))
    : goldenOutput(scenario.key)

/** Runs `scenario`; writes its golden output when generating; compares. */
const matchesBase = (scenario: OutputScenario) => (harness: Harness) =>
  Effect.gen(function* () {
    const output = yield* scenario.run(harness)
    if (Option.isSome(writingTo)) writeGoldenOutput(scenario.key, output)
    expect(output).toBe(expectedOutput(scenario))
  })

describe("output with no settlement is the base commit's (fact 13)", () => {
  for (const scenario of settleFreeScenarios)
    it.effect(
      scenario.key,
      () => withHarness(scenario.options, matchesBase(scenario)),
      repositoryHarnessMillis,
    )
})
