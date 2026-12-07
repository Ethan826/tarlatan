// `NoReviewOwed` from the log alone (dogfood-23 review finding F2): after a
// passing gate review, a flagless review is refused with `NoReviewOwed`,
// whose `next` names `tl session close --finished`, before Codex's pin
// check, so a configured Codex pin that is not the verified one cannot hide
// it; nothing is appended, nothing launched and no git runs. The optional
// re-review after an overrule is not refused from the log: with the same
// pin it reaches the pin check and stops there with `CodexPinUnverified`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { noReviewOwedNext } from "../../src/features/command-refusals-gate.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterClean, afterFindings } from "./handoff-steps.ts"
import { overruled } from "./rulings-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { pins, repositoryHarnessMillis } from "./session-harness-constants.ts"

/** A Codex version the review profile was not verified on. */
const otherPin = "codex-cli 0.171.0"

/** The harness's context with a configured Codex pin never verified. */
const unverifiedCodex = (harness: Harness): SessionContext => ({
  ...harness.context,
  settings: {
    ...harness.context.settings,
    pins: { ...pins, [Clients.Codex]: otherPin },
  },
})

/**
 * Runs a flagless `review --waive --attest` under the unverified pin with a
 * clean review queued; expects it to append, launch and run no git, and
 * returns its failure.
 */
const stoppedReview = (harness: Harness) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const gitCalls = harness.gitCalls.length
    harness.client.enqueue(codexReviewClean)
    const exit = yield* Effect.exit(
      review(unverifiedCodex(harness), { waive: true, attest: true }),
    )
    harness.client.clearQueue()
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.client.launches.length).toBe(launches)
    expect(harness.gitCalls.length).toBe(gitCalls)
    return Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined
  })

const notOwedBeforePin = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    expect(yield* stoppedReview(harness)).toMatchObject({
      _tag: "CommandRefused",
      reasons: [{ _tag: "NoReviewOwed", next: noReviewOwedNext }],
    })
  })

const reReviewReachesPin = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* overruled(harness, "F1", "The name is optional.")
    const failure = yield* stoppedReview(harness)
    expect(Schema.is(CodexPinUnverified)(failure)).toBe(true)
  })

describe("NoReviewOwed from the log", () => {
  it("names close in its next step", () => {
    expect(noReviewOwedNext).toContain("`tl session close --finished")
  })
  it.effect(
    "refuses a review after a passing gate before Codex's pin check",
    () => withHarness({ repository: true }, notOwedBeforePin),
    repositoryHarnessMillis,
  )
  it.effect(
    "lets the re-review after an overrule reach the pin check",
    () => withHarness({ repository: true }, reReviewReachesPin),
    repositoryHarnessMillis,
  )
})
