// A review's rollout record (dogfood-9 owner ruling 8): after Codex
// exits and before batch F, tarlatan walks the reviewer's own
// `CODEX_HOME/sessions` for `rollout-*-<thread id>.jsonl`, publishes a
// copy beside the attempt's files at 0600 and records
// `ReviewRolloutRecorded` with the copy's digest, in batch F's order. A
// rollout only in the owner's `~/.codex`, which tarlatan's environment
// names as `HOME` and `CODEX_HOME`, is not taken. `Finished.endedAt` is
// sampled and the end tree kept before the walk, so a slow walk moves
// neither, and a worktree edit made while it runs is not in the end tree
// (finding D9-REVIEW-18). The cases recorded missing are in
// review-rollout-missing-walk.test.ts and
// review-rollout-missing-thread.test.ts.

// A review's rollout record (dogfood-9 owner ruling 8): after Codex
// exits and before batch F, tarlatan walks the reviewer's own
// `CODEX_HOME/sessions` for `rollout-*-<thread id>.jsonl`, publishes a
// copy beside the attempt's files at 0600 and records
// `ReviewRolloutRecorded` with the copy's digest, in batch F's order. A
// rollout only in the owner's `~/.codex`, which tarlatan's environment
// names as `HOME` and `CODEX_HOME`, is not taken. `Finished.endedAt` is
// sampled and the end tree kept before the walk, so a slow walk moves
// neither, and a worktree edit made while it runs is not in the end tree
// (finding D9-REVIEW-18). The cases recorded missing are in
// review-rollout-missing-thread.test.ts and
// review-rollout-missing-walk.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Clock, Effect, MutableRef, Option, Schema } from "effect"
import { TestClock } from "effect/testing"
import { readFileSync, writeFileSync } from "node:fs"
import { Finished, ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { ThreadId } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtStart,
  type KeptPoint,
} from "../../src/domain/kept-points.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { SnapshotKept } from "../../src/domain/retry-events.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { walkFiles } from "../../src/runtime/file-walk.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import { rolloutName, rolloutText } from "../fixtures/clients/fake-client.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { batchF, rolloutEvent } from "./review-rollout-fixtures.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

const recordsTheRollout = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.trace.length = 0
    const recorded = yield* reviewed(harness, findings.codexReviewFindings)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(batchF(harness)).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
        "StepCostRecorded",
        "FindingsRecorded",
        "ReviewRolloutRecorded",
        "SnapshotKept",
      ),
    )
    const paths = codexHomePaths(harness.dir)
    const sessionId = yield* sessionIdOf(harness)
    const rolloutPath =
      `${harness.dir}/` + `${sessionId}.${recorded.opId}.rollout.jsonl`
    const sourcePath =
      `${paths.sessions}/2026/11/29/` + rolloutName(codexThreadId)
    expect(yield* rolloutEvent(harness)).toEqual(
      new ReviewRolloutRecorded({
        sessionId,
        opId: recorded.opId,
        threadId: ThreadId.make(codexThreadId),
        sourcePath,
        rolloutPath,
        rolloutSha256: Sha256.make(sha256Of(readFileSync(rolloutPath))),
      }),
    )
    expect(readFileSync(rolloutPath, "utf8")).toBe(rolloutText(codexThreadId))
    expect(sha256Of(readFileSync(sourcePath))).toBe(
      sha256Of(readFileSync(rolloutPath)),
    )
    expect(harness.walkedRoots()).toEqual([paths.sessions])
  })

/** How far the slow walk moves the clock, in milliseconds. */
const slowWalkMillis = 1_000

const endSampledBeforeRollout = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const walkStarted = MutableRef.make(Option.none<number>())
    harness.walkScript.walk = (root) =>
      Effect.gen(function* () {
        MutableRef.set(walkStarted, Option.some(yield* Clock.currentTimeMillis))
        yield* TestClock.adjust(slowWalkMillis)
        return yield* walkFiles(root)
      })
    yield* reviewed(harness, findings.codexReviewFindings)
    const finished = yield* Effect.fromOption(
      Arr.findLast(yield* eventsOf(harness), Schema.is(Finished)),
    )
    expect(Option.some(finished.endedAt)).toEqual(MutableRef.get(walkStarted))
    expect(Schema.is(ReviewRolloutRecorded)(yield* rolloutEvent(harness))).toBe(
      true,
    )
  })

/** The tree kept at the first point that `isPoint` selects. */
const keptTree = (
  kept: ReadonlyArray<SnapshotKept>,
  isPoint: (point: KeptPoint) => boolean,
) =>
  Option.map(
    Arr.findFirst(kept, (event) => isPoint(event.point)),
    (event) => event.tree,
  )

/** Whether `point` is attempt `opId`'s start. */
const startOf = (opId: string) => (point: KeptPoint) =>
  Schema.is(KeptAtStart)(point) && point.opId === opId

/** Whether `point` is attempt `opId`'s end. */
const endOf = (opId: string) => (point: KeptPoint) =>
  Schema.is(KeptAtEnd)(point) && point.opId === opId

/**
 * Finding D9-REVIEW-18: the end tree is kept before the rollout step, so
 * an edit to the worktree made while the walk runs is not in it. The
 * review itself edits nothing, so its end tree is its start tree; a
 * snapshot taken after the walk would hold the edit.
 */
const endKeptBeforeRollout = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.walkScript.walk = (root) =>
      Effect.andThen(
        Effect.sync(() => {
          writeFileSync(
            `${harness.worktree.path}/greeting.txt`,
            "Changed during the walk.\n",
          )
        }),
        walkFiles(root),
      )
    const recorded = yield* reviewed(harness, findings.codexReviewFindings)
    const kept = Arr.filter(yield* eventsOf(harness), Schema.is(SnapshotKept))
    const start = keptTree(kept, startOf(recorded.opId))
    expect(Option.isSome(start)).toBe(true)
    expect(keptTree(kept, endOf(recorded.opId))).toEqual(start)
    expect(Schema.is(ReviewRolloutRecorded)(yield* rolloutEvent(harness))).toBe(
      true,
    )
  })

describe("a review's rollout record", () => {
  it.effect(
    "samples Finished's end before the rollout step, so a slow walk does " +
      "not move it",
    () => withHarness({ repository: true }, endSampledBeforeRollout),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps the end tree before the rollout step, so an edit made during " +
      "the walk is not in it",
    () => withHarness({ repository: true }, endKeptBeforeRollout),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the one rollout of the one thread with its copy's digest, " +
      "in batch F's order",
    () => withHarness({ repository: true }, recordsTheRollout),
    repositoryHarnessMillis,
  )
})
