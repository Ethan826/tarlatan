import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, Result } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { ClientUnpinned } from "../../src/domain/client-pins.ts"
import { TaskReviewIntended, RolloutMissing } from "../../src/domain/events.ts"
import {
  ChangesRequested,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { claudeReviewArgv } from "../../src/domain/profiles.ts"
import { StepCostRecorded } from "../../src/domain/step-cost.ts"
import { PinMismatch } from "../../src/features/command-refusals.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import * as reviewSettings from "../../src/format/claude-review-settings.ts"
import { reviewerDenialRule } from "../../src/format/denials.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { ReviewScratchFiles } from "../../src/program/review-scratch.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import {
  claudeReview,
  claudeReviewClean,
  claudeReviewFinding,
} from "../fixtures/clients/claude-review.ts"
import { claudeUsageLimit } from "../fixtures/clients/claude-usage-limit.ts"
import * as messages from "../fixtures/clients/review-incomplete-messages.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import { claudeCostOf, costFixture } from "../features/step-cost-fixtures.ts"
import { countingFiles, diskReviewScratchFiles } from "./review-tmpdir-files.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { emptyPaths } from "../format/task-review-path-fixtures.ts"
import type { Harness } from "./session-harness-types.ts"
import { append, failureHold, quotaHold } from "./session-steps.ts"
import { refusedBefore, reviewContext } from "./task-review-fixtures.ts"
import { setVersion, versionOf } from "../runtime/store-version-fixtures.ts"

const options = (harness: Harness) => ({
  taskFile: harness.taskFile,
  includes: [],
  client: Clients.Claude,
})

const reviewed = (harness: Harness, script: ClientScript) =>
  Effect.suspend(() => {
    harness.client.enqueue(script)
    return taskReview(reviewContext(harness), options(harness))
  })

const launched = (harness: Harness) =>
  Effect.gen(function* () {
    const context = reviewContext(harness)
    const homeCalls: Array<number> = []
    const counted = countingFiles(diskReviewScratchFiles)
    const review = taskReview(
      {
        ...context,
        capabilities: {
          ...context.capabilities,
          prepareCodexHome: Effect.sync(() => {
            homeCalls.push(1)
          }),
        },
        settings: {
          ...context.settings,
          pins: { ...context.settings.pins, [Clients.Codex]: "unverified" },
        },
      },
      options(harness),
    )
    harness.client.enqueue({
      ...claudeReviewFinding,
      lines: [...claudeReviewClean.lines, ...claudeReviewFinding.lines],
    })
    const raw = costFixture("claude-two-models.jsonl")
    harness.inject.publishedBytes = Option.some((path) =>
      path.endsWith(".raw.jsonl") ? Option.some(raw) : Option.none(),
    )
    const recorded = yield* Effect.provideService(
      review,
      ReviewScratchFiles,
      counted.files,
    )
    expect(recorded.outcome).toEqual(new ChangesRequested())
    expect(recorded.findings).toMatchObject(Option.some([{ id: "F1" }]))
    const events = yield* eventsOf(harness)
    const intent = yield* Effect.fromOption(
      Arr.findLast(events, Schema.is(TaskReviewIntended)),
    )
    expect(intent.client).toBe(Clients.Claude)
    const brief = readFileSync(intent.brief.path, "utf8")
    const settingsFile = `${harness.dir}/claude-review-settings.json`
    const launch = harness.client.launches[0]
    expect(launch?.argv).toEqual(claudeReviewArgv({ brief, settingsFile }))
    expect(launch?.cwd).toBe(harness.worktree.path)
    expect(launch?.env).toEqual(
      clientEnvironment(context.capabilities.parentEnvironment),
    )
    const settings = yield* Effect.fromResult(
      reviewSettings.claudeReviewSettings(harness.worktree),
    )
    expect(readFileSync(settingsFile, "utf8")).toBe(settings)
    expect(brief).not.toContain("$TMPDIR")
    expect(brief).toContain("below, and nothing else.\nChange nothing.\n")
    expect(brief).toContain(
      `## If something is denied\n\n${reviewerDenialRule}\n\n` +
        `${emptyPaths}\n\n## Questions`,
    )
    expect(recorded.rollout).toEqual(
      new RolloutMissing({ reason: "Claude keeps no rollout" }),
    )
    expect(homeCalls).toEqual([])
    expect(counted.prepared).toEqual([])
    expect(counted.made).toEqual([])
    expect(harness.walkedRoots()).toEqual([])
    for (const file of [recorded.files.handoff, recorded.files.lastMessage]) {
      const bytes = readFileSync(file.path)
      expect(bytes.toString()).toBe(findings.findingsReviewMessage)
      expect(file.sha256).toBe(sha256Of(bytes))
    }
    const cost = yield* Effect.fromOption(
      Arr.findLast(events, Schema.is(StepCostRecorded)),
    )
    expect(cost.client).toBe(Clients.Claude)
    expect(cost.reported).toEqual(claudeCostOf(raw))
    expect(harness.trace[harness.trace.length - 1]).toMatchObject(
      logBatch("TaskReviewRecorded", "StepCostRecorded"),
    )
  })

const offPin = (harness: Harness) => {
  const context = reviewContext(harness)
  return refusedBefore(
    harness,
    taskReview(
      {
        ...context,
        capabilities: {
          ...context.capabilities,
          readClientVersion: () =>
            Effect.succeed({
              exitCode: 0,
              stdout: "0.0.0 (Claude Code)",
              stderr: "",
            }),
        },
      },
      options(harness),
    ),
    (error) =>
      Schema.is(CommandRefused)(error) &&
      error.reasons.some(Schema.is(PinMismatch)),
  )
}

const unpinned = (harness: Harness) => {
  const context = reviewContext(harness)
  return refusedBefore(
    harness,
    taskReview(
      {
        ...context,
        settings: { ...context.settings, pins: {} },
      },
      options(harness),
    ),
    (error) =>
      Schema.is(ClientUnpinned)(error) &&
      error.client === Clients.Claude &&
      error.role === "the task reviewer",
  )
}

const formatVersions = (harness: Harness) =>
  Effect.gen(function* () {
    const log = `${harness.dir}/log.sqlite`
    yield* reviewed(harness, claudeReviewClean)
    expect(yield* versionOf(log)).toBe(4)
    yield* setVersion(log, 5)
    yield* reviewed(harness, claudeReviewClean)
    expect(yield* versionOf(log)).toBe(5)
  })

const quotaHolds = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [
      quotaHold(Clients.Claude),
      quotaHold(Clients.Codex),
    ])
    yield* reviewed(harness, claudeReviewClean)
    expect(harness.client.launches).toHaveLength(1)
  })

const nonQuotaHold = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [failureHold])
    const result = yield* Effect.result(reviewed(harness, claudeReviewClean))
    expect(Result.isFailure(result)).toBe(true)
    expect(harness.client.launches).toEqual([])
  })

const failureOutcomes = (harness: Harness) =>
  Effect.gen(function* () {
    const incomplete = yield* reviewed(
      harness,
      claudeReview(messages.incompleteWithFindings),
    )
    expect(incomplete.outcome).toBeInstanceOf(Unclassified)
    expect(incomplete.findings).toEqual(Option.none())
    const limited = yield* reviewed(harness, claudeUsageLimit)
    expect(limited.outcome).toBeInstanceOf(RateLimited)
    expect(limited.findings).toEqual(Option.none())
    const retried = yield* reviewed(harness, claudeReviewClean)
    expect(retried.outcome).toEqual(new Success())
  })

describe("Claude task review", () => {
  it.effect(
    "uses Claude's profile, last result, hashes, rollout and cost",
    () => withHarness({}, launched),
  )
  it.effect("refuses an off-pin Claude before intent", () =>
    withHarness({}, offPin),
  )
  it.effect("refuses an unpinned override before intent", () =>
    withHarness({}, unpinned),
  )
  it.effect("raises a fresh log to format 4 and preserves format 5", () =>
    withHarness({}, formatVersions),
  )
  it.effect("ignores quota holds for either provider", () =>
    withHarness({}, quotaHolds),
  )
  it.effect("refuses a non-quota hold", () => withHarness({}, nonQuotaHold))
  it.effect("classifies an incomplete marker and a usage limit", () =>
    withHarness({}, failureOutcomes),
  )
})
