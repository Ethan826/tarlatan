// A review's rollout recorded missing (dogfood-9 owner ruling 8): two
// matching files, no thread, two threads, an id that does not decode (a
// path separator, or only the last group of a real id), or a walk, read
// or publish that failed (the harness's scriptable walk and injections)
// records `ReviewRolloutMissing` with the reason, and the review's
// outcome and the command's success stay as they were. Batch F holds
// `Finished`, `ReportRecorded`, `FindingsRecorded`, the rollout event and
// `SnapshotKept(KeptAtEnd)`, in that order.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { FilesUnwalked, type WalkFiles } from "../../src/runtime/file-walk.ts"
import {
  codexThreadId,
  threadStartedLine,
} from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { codexReviewFindings } from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  rolloutName,
} from "../fixtures/clients/fake-client.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import {
  batchF,
  missingReason,
  otherThreadId,
  withStarts,
} from "./review-rollout-fixtures.ts"
import {
  eventsOf,
  type Harness,
  logBatch,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"

/** A clean review that leaves two rollouts of its thread in its own sessions tree. */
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
        "FindingsRecorded",
        "ReviewRolloutMissing",
        "SnapshotKept",
      ),
    )
  })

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
      `the review's stream started 2 threads: ${codexThreadId}, ${otherThreadId}`,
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

/** The last group of {@link codexThreadId}, which the name of every rollout of that thread ends in. */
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
    const recorded = yield* reviewed(harness, codexReviewFindings)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(yield* missingReason(harness)).toBe(
      `the sessions directory ${codexHomePaths(harness.dir).sessions} could not be walked: injected`,
    )
    expect(batchF(harness)).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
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
    const recorded = yield* reviewed(harness, codexReviewFindings)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(yield* missingReason(harness)).toMatch(
      new RegExp(`/${rolloutName(codexThreadId)} could not be read: injected$`),
    )
    expect(batchF(harness)).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
        "FindingsRecorded",
        "ReviewRolloutMissing",
        "SnapshotKept",
      ),
    )
  })

describe("a review's rollout record", () => {
  it.effect(
    "records the rollout missing when the sessions tree cannot be walked, and the outcome stands",
    () => withHarness({ repository: true }, walkFailureMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when the rollout cannot be read, and the outcome stands",
    () => withHarness({ repository: true }, readFailureMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when two files match, and the review still succeeds",
    () => withHarness({ repository: true }, twoFilesMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when the stream started no thread, in batch F's order",
    () => withHarness({ repository: true }, noThreadMissing),
    repositoryHarnessMillis,
  )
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
    "records the rollout missing when the thread id is only the last group of a real id",
    () => withHarness({ repository: true }, fragmentIdMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the rollout missing when its copy cannot be published, and the command succeeds",
    () => withHarness({ repository: true }, publishFailureMissing),
    repositoryHarnessMillis,
  )
})
