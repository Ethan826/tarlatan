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
//
// Dogfood-39 ruling 5: the golden is not regenerated. When comparing (not
// when generating), each golden review brief has v0.3.6's findings request
// replaced by the one-block request, exactly once, which the test asserts
// (window-briefs-one-block.ts); every other byte is compared as before.
// At the base (v0.3.9) the two review cases fail at that comparison, since
// its briefs still hold the old request; the rest stay regression guards.
// Dogfood-43b ruling 5: substitute the old Codex correction Denials once
// with the no-tests Denials, also only when comparing the stored golden.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  denialsWithoutTests,
  denialsWithTests,
} from "../format/codex-denials-goldens.ts"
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
import { requestsIn, substituted } from "./window-briefs-one-block.ts"
import { withIncompleteWork } from "../format/work-incomplete-brief.ts"
import { withRunFromRoot } from "../format/run-from-root-brief.ts"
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
    expect(brief).toBe(expectedBrief(scenario.key))
  })

/**
 * The golden brief under `key` as this build must give it: as stored when
 * generating, so the self-comparison is unchanged; otherwise with v0.3.6's
 * findings request replaced by the one-block request (dogfood-39 ruling 5),
 * which must occur exactly once in each review brief and not elsewhere,
 * and the old Codex editing Denials replaced exactly once in the Codex
 * correction brief and nowhere else (dogfood-43b ruling 5). For
 * dogfood-45 ruling 7, the counted insertion of the incomplete-work
 * paragraph occurs exactly once in each -correctBrief key. For dogfood-52
 * (rulings 3 and 4), Claude's correction brief takes the new "Denials"
 * text, replaced exactly once.
 */
const expectedBrief = (key: string) => {
  const golden = goldenBrief(key)
  if (Option.isSome(writingTo)) return golden
  const ruled = substituted(golden)
  expect({ key, found: ruled.found }).toEqual({ key, found: requestsIn(key) })
  const parts = ruled.text.split(denialsWithTests)
  expect({ key, found: parts.length - 1 }).toEqual({
    key,
    found: key === "codex-correctBrief" ? 1 : 0,
  })
  const text = parts.join(denialsWithoutTests)
  const worked = key.endsWith("-correctBrief") ? withIncompleteWork(text) : text
  return key === "claude-correctBrief" ? withRunFromRoot(worked) : worked
}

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
