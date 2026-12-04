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
// review-rollout-missing.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Clock, Effect, MutableRef, Option, Schema } from "effect"
import { TestClock } from "effect/testing"
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { Finished, ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { ThreadId } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtStart,
  type KeptPoint,
} from "../../src/domain/kept-snapshots.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { SnapshotKept } from "../../src/domain/session-events.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { walkFiles } from "../../src/runtime/file-walk.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { codexReviewFindings } from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  rolloutName,
  rolloutText,
  writeRollout,
} from "../fixtures/clients/fake-client.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import {
  batchF,
  missingReason,
  rolloutEvent,
} from "./review-rollout-fixtures.ts"
import {
  eventsOf,
  type Harness,
  logBatch,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"

const recordsTheRollout = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    harness.trace.length = 0
    const recorded = yield* reviewed(harness, codexReviewFindings)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(batchF(harness)).toMatchObject(
      logBatch(
        "Finished",
        "ReportRecorded",
        "FindingsRecorded",
        "ReviewRolloutRecorded",
        "SnapshotKept",
      ),
    )
    const paths = codexHomePaths(harness.dir)
    const sessionId = yield* sessionIdOf(harness)
    const rolloutPath = `${harness.dir}/${sessionId}.${recorded.opId}.rollout.jsonl`
    const sourcePath = `${paths.sessions}/2026/11/29/${rolloutName(codexThreadId)}`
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

/** The permission bits of a file's mode. */
const permissionBits = 0o777

/** A state directory any local user may list and enter, which production accepts. */
const openStateDirectory = 0o755

/** Read and write for the owner only. */
const ownerOnly = 0o600

/**
 * Review D9-REVIEW-11: with the state directory at 0755, the rollout's
 * copy is still 0600, so it shows no other local user the transcript
 * that the 0700 home protects.
 */
const rolloutCopyPrivate = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    chmodSync(harness.dir, openStateDirectory)
    const recorded = yield* reviewed(harness, codexReviewFindings)
    const event = yield* rolloutEvent(harness)
    expect(Schema.is(ReviewRolloutRecorded)(event)).toBe(true)
    const sessionId = yield* sessionIdOf(harness)
    const rolloutPath = `${harness.dir}/${sessionId}.${recorded.opId}.rollout.jsonl`
    expect(lstatSync(rolloutPath).mode & permissionBits).toBe(ownerOnly)
  })

/** A clean review that writes no rollout of its own. */
const noOwnRollout: ClientScript = { ...codexReviewClean, rollouts: [] }

/**
 * The harness's context with tarlatan's environment naming the owner's
 * home `ownerHome` as `HOME` and its `.codex` as `CODEX_HOME`, as the
 * owner's shell would.
 */
const withOwnerHome = (
  harness: Harness,
  ownerHome: string,
): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    parentEnvironment: {
      PATH: "/usr/bin",
      HOME: ownerHome,
      CODEX_HOME: `${ownerHome}/.codex`,
    },
  },
})

const ownerRolloutIgnored = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const ownerHome = `${harness.dir}/owner-home`
    mkdirSync(ownerHome)
    mkdirSync(`${ownerHome}/.codex`)
    const ownerRollout = writeRollout(`${ownerHome}/.codex`, codexThreadId)
    harness.client.enqueue(noOwnRollout)
    const recorded = yield* review(withOwnerHome(harness, ownerHome), {
      waive: true,
      attest: true,
    })
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toBe(
      `no rollout-*-${codexThreadId}.jsonl is under the reviewer's sessions directory`,
    )
    expect(harness.walkedRoots()).toEqual([
      codexHomePaths(harness.dir).sessions,
    ])
    expect(readFileSync(ownerRollout, "utf8")).toBe(rolloutText(codexThreadId))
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
    yield* reviewed(harness, codexReviewFindings)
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
    const recorded = yield* reviewed(harness, codexReviewFindings)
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
    "samples Finished's end before the rollout step, so a slow walk does not move it",
    () => withHarness({ repository: true }, endSampledBeforeRollout),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps the end tree before the rollout step, so an edit made during the walk is not in it",
    () => withHarness({ repository: true }, endKeptBeforeRollout),
    repositoryHarnessMillis,
  )
  it.effect(
    "records the one rollout of the one thread with its copy's digest, in batch F's order",
    () => withHarness({ repository: true }, recordsTheRollout),
    repositoryHarnessMillis,
  )
  it.effect(
    "publishes the rollout's copy at 0600 in a state directory at 0755",
    () => withHarness({ repository: true }, rolloutCopyPrivate),
    repositoryHarnessMillis,
  )
  it.effect(
    "does not take a rollout of the thread that is only in the owner's ~/.codex",
    () => withHarness({ repository: true }, ownerRolloutIgnored),
    repositoryHarnessMillis,
  )
})
