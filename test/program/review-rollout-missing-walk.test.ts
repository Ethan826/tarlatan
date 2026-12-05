// A review's rollout recorded missing (dogfood-9 owner ruling 8): two
// matching files, no thread, two threads, an id that does not decode (a
// path separator, or only the last group of a real id), or a walk, read
// or publish that failed (the harness's scriptable walk and injections)
// records `ReviewRolloutMissing` with the reason, and the review's
// outcome and the command's success stay as they were. Batch F holds
// `Finished`, `ReportRecorded`, `FindingsRecorded`, the rollout event and
// `SnapshotKept(KeptAtEnd)`, in that order.

// A review's rollout recorded missing (dogfood-9 owner ruling 8): a
// sessions walk that failed, a rollout that cannot be read (the harness's
// scriptable walk and injections), two matching files, or a stream that
// started no thread records `ReviewRolloutMissing` with the reason, and
// the review's outcome and the command's success stay as they were. Batch
// F holds `Finished`, `ReportRecorded`, `FindingsRecorded`, the rollout
// event and `SnapshotKept(KeptAtEnd)`, in that order. Two threads, an id
// that does not decode and a copy that cannot be published are in
// review-rollout-missing-thread.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { FilesUnwalked, type WalkFiles } from "../../src/runtime/file-walk.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  rolloutName,
} from "../fixtures/clients/fake-client.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { batchF, missingReason, withStarts } from "./review-rollout-fixtures.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/**
 * A clean review that leaves two rollouts of its thread in its own sessions
 * tree.
 */
const twoRollouts: ClientScript = {
  ...codexReviewClean,
  alongside: (launch) => {
    const second = `${launch.env.CODEX_HOME ?? ""}/sessions/2026/11/30`
    mkdirSync(second)
    writeFileSync(
      `${second}/rollout-2026-11-30T00-00-01-${codexThreadId}.jsonl`,
      "{}\n",
    )
  },
}

const twoFilesMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, twoRollouts)
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toMatch(
      new RegExp(`^2 rollouts of thread ${codexThreadId}: `),
    )
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(ReviewRolloutRecorded)),
    ).toEqual([])
  })

const noThreadMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, {
      ...codexReviewClean,
      lines: withStarts([]),
    })
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toBe(
      "the review's stream started no thread",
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

/** A walk that fails as a sessions tree that cannot be listed would. */
const failingWalk: WalkFiles = (root) =>
  Effect.fail(new FilesUnwalked({ root, reason: "injected" }))

const walkFailureMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.trace.length = 0
    harness.walkScript.walk = failingWalk
    const recorded = yield* reviewed(harness, findings.codexReviewFindings)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(yield* missingReason(harness)).toBe(
      `the sessions directory ${codexHomePaths(harness.dir).sessions} ` +
        `could not be walked: injected`,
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

const readFailureMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.trace.length = 0
    harness.inject.readFails = Option.some(
      String.endsWith(rolloutName(codexThreadId)),
    )
    const recorded = yield* reviewed(harness, findings.codexReviewFindings)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(yield* missingReason(harness)).toMatch(
      new RegExp(`/${rolloutName(codexThreadId)} could not be read: injected$`),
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
    "records the rollout missing when the sessions tree cannot be " +
      "walked, and the outcome stands",
    () => withHarness({ repository: true }, walkFailureMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when the rollout cannot be read, and " +
      "the outcome stands",
    () => withHarness({ repository: true }, readFailureMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when two files match, and the review " +
      "still succeeds",
    () => withHarness({ repository: true }, twoFilesMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when the stream started no thread, in " +
      "batch F's order",
    () => withHarness({ repository: true }, noThreadMissing),
    repositoryHarnessMillis,
  )
})
