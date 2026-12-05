// A review records its rollout missing when the stream names two threads, a
// thread id holds a separator, or its copy cannot be published.
// Split from review-rollout-missing.test.ts; its full header is in
// review-rollout-missing-walk.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, String } from "effect"
import { existsSync } from "node:fs"
import { Success } from "../../src/domain/outcomes.ts"
import {
  codexThreadId,
  threadStartedLine,
} from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import {
  batchF,
  missingReason,
  otherThreadId,
  withStarts,
} from "./review-rollout-fixtures.ts"
import { logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

const twoThreadsMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const lines = withStarts([
      threadStartedLine(codexThreadId),
      threadStartedLine(otherThreadId),
    ])
    const recorded = yield* reviewed(harness, {
      ...codexReviewClean,
      lines,
      rollouts: [codexThreadId, otherThreadId],
    })
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toBe(
      `the review's stream started 2 threads: ${codexThreadId}, ` +
        otherThreadId,
    )
  })

const separatorIdMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const lines = withStarts([
      threadStartedLine("../../owner/.codex/sessions/x"),
    ])
    const recorded = yield* reviewed(harness, { ...codexReviewClean, lines })
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toMatch(
      /^a thread\.started event does not decode: /,
    )
  })

/**
 * The last group of {@link codexThreadId}, which the name of every rollout of
 * that thread ends in.
 */
const trailingFragment = "dfc74e647ccd"

/**
 * Review D9-REVIEW-12: a stream naming only a valid-looking trailing
 * fragment of a real id does not select that thread's rollout, which is
 * in the sessions tree; the id does not decode, and nothing is copied.
 */
const fragmentIdMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const lines = withStarts([threadStartedLine(trailingFragment)])
    const recorded = yield* reviewed(harness, {
      ...codexReviewClean,
      lines,
      rollouts: [codexThreadId],
    })
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toMatch(
      /^a thread\.started event does not decode: /,
    )
    const sessionId = yield* sessionIdOf(harness)
    expect(
      existsSync(`${harness.dir}/${sessionId}.${recorded.opId}.rollout.jsonl`),
    ).toBe(false)
  })

const publishFailureMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.inject.publishFails = Option.some(String.endsWith(".rollout.jsonl"))
    const recorded = yield* reviewed(harness, codexReviewClean)
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toMatch(
      /\.rollout\.jsonl could not be published: injected$/,
    )
    expect(batchF(harness)).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
        "StepCostRecorded",
        "FindingsRecorded",
        "ReviewRolloutMissing",
        "SnapshotKept",
      ),
    )
  })

describe("a review's rollout record", () => {
  it.effect(
    "records the rollout missing when the stream started two threads",
    () => withHarness({ repository: true }, twoThreadsMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when the thread id holds a path separator",
    () => withHarness({ repository: true }, separatorIdMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when the thread id is only the last " +
      "group of a real id",
    () => withHarness({ repository: true }, fragmentIdMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when its copy cannot be published, and " +
      "the command succeeds",
    () => withHarness({ repository: true }, publishFailureMissing),
    repositoryHarnessMillis,
  )
})
