// Dogfood-37 ruling 9 and the "Unchanged" row: where a session logs its
// changes only inside the briefs' windows, the review and correction
// briefs of this build are 0.3.6's, byte for byte, their run-specific
// values written as placeholders (window-briefs-golden.ts). The sessions
// are window-briefs-scenarios.ts's: a first review after a logged change
// and a correction after a change logged since the review, on a snapshot
// other than the reviewed tree, for Claude and Codex. The golden is what
// v0.3.6's own Program and Format gave those sessions, end to end
// (correction F3), so a Program change to a window brief's inputs fails
// here as a Format change does. The replay's case decodes the log v0.3.6
// recorded for the replay, folds and encodes it with this build twice,
// and compares each read with v0.3.6's encoded fold of the same log, and
// the open session's keys both ways (correction F4).
//
// With TL_WINDOW_GOLDEN_OUT set, run in a checkout of v0.3.6 (the command
// is in window-briefs-golden.ts), it first writes the golden from that
// checkout. Counterexamples: any byte of these briefs changed; a state
// key added or dropped; a different fold of the same log. Regression
// guard; needs no base stub (it imports only modules v0.3.6 has). Until
// the coordinator writes the golden, each comparison fails naming it.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  goldenBrief,
  goldenReplay,
  normalizedWithOps,
  writeGoldenBrief,
  writeGoldenReplay,
  writingTo,
} from "./window-briefs-golden.ts"
import { recordedReplay, storedReplayCompared } from "./window-briefs-replay.ts"
import {
  replayLogged,
  type WindowScenario,
  windowScenarios,
} from "./window-briefs-scenarios.ts"

/** Runs `scenario`; writes its golden brief when generating; compares. */
const matchesBaseline = (scenario: WindowScenario) => (harness: Harness) =>
  Effect.gen(function* () {
    const captured = yield* scenario.run(harness)
    const events = yield* eventsOf(harness)
    const brief = normalizedWithOps(
      captured.brief,
      harness,
      captured.sessionId,
      events,
    )
    if (Option.isSome(writingTo)) writeGoldenBrief(scenario.key, brief)
    expect(brief).toBe(goldenBrief(scenario.key))
  })

/**
 * Runs the replay; stores its log and state when generating; compares
 * this build's fold of the stored log with the stored state.
 */
const replayMatches = (harness: Harness) =>
  Effect.gen(function* () {
    const sessionId = yield* replayLogged(harness)
    if (Option.isSome(writingTo))
      writeGoldenReplay(yield* recordedReplay(harness, sessionId))
    const stored = goldenReplay()
    expect(Option.isSome(stored)).toBe(true)
    const replay = yield* Effect.fromOption(stored)
    const compared = yield* storedReplayCompared(replay)
    expect(compared.reads).toEqual([replay.state, replay.state])
    expect(compared.storedKeys).not.toEqual([])
    expect(compared.missing).toEqual([])
    expect(compared.added).toEqual([])
    expect(compared.keysOrdered).toEqual(compared.storedKeys)
  })

describe("window briefs are 0.3.6's (dogfood-37 ruling 9)", () => {
  for (const scenario of windowScenarios)
    it.effect(
      scenario.key,
      () => withHarness(scenario.options, matchesBaseline(scenario)),
      repositoryHarnessMillis,
    )
  it.effect(
    "the replay's stored log folds to 0.3.6's state",
    () => withHarness({ repository: true }, replayMatches),
    repositoryHarnessMillis,
  )
})
