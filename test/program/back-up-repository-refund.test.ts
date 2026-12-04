// A back-up over a real repository refunds the corrections it
// supersedes, or keeps them counted with `--keep-count`, which the next
// `correct` shows; from a rejected review to the earlier implementation
// it clears the rejection.
// Split from back-up-repository.test.ts; its full header is in
// back-up-repository-restore.test.ts.
import { atTheLimit } from "./back-up-repository-fixtures.ts"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { correct } from "../../src/program/correct.ts"
import {
  afterFindings,
  corrected,
  editing,
  ownerFindings,
  rejected,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"
import {
  implementedGreeting,
  correctedGreeting,
  backedUpTo,
  launchedAt,
  toAttemptOf,
  sessionNow,
  greeting,
} from "./back-up-repository-fixtures.ts"

const refundAllowsCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    const secondReview = yield* atTheLimit(harness)
    yield* backedUpTo(harness, toAttemptOf(secondReview))
    expect(greeting(harness)).toBe(correctedGreeting)
    expect((yield* sessionNow(harness)).corrections).toBe(1)
    const third = yield* corrected(
      harness,
      editing("Hello, Lin.\n", "Named Lin."),
      { waive: true },
    )
    expect(third.outcome).toEqual(new Success())
    expect((yield* sessionNow(harness)).corrections).toBe(2)
  })

const clearsLaterRejection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* rejected(harness)
    expect(foldSession(yield* eventsOf(harness)).state).toMatchObject({
      _tag: "Rejected",
      fromOpId: firstReview.opId,
    })
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(greeting(harness)).toBe(implementedGreeting)
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({ opId: implementation.opId, usable: true })
    const relaunch = yield* reviewed(harness)
    expect(relaunch.opId).not.toBe(firstReview.opId)
  })

const keepCountRefusesCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    const secondReview = yield* atTheLimit(harness)
    yield* backedUpTo(harness, toAttemptOf(secondReview), true)
    expect(greeting(harness)).toBe(correctedGreeting)
    expect((yield* sessionNow(harness)).corrections).toBe(2)
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["CorrectionsExhausted"],
    )
  })

describe("back-up over a real repository", () => {
  it.effect(
    "refunds the corrections it supersedes, so the next correct runs",
    () => withHarness({ repository: true }, refundAllowsCorrect),
    repositoryHarnessMillis,
  )
  it.effect(
    "from a rejected review to the earlier implementation clears the " +
      "rejection, and a review then runs",
    () => withHarness({ repository: true }, clearsLaterRejection),
    repositoryHarnessMillis,
  )
  it.effect(
    "with --keep-count keeps them counted, so the next correct is refused " +
      "at the limit",
    () => withHarness({ repository: true }, keepCountRefusesCorrect),
    repositoryHarnessMillis,
  )
})
