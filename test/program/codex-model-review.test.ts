// Dogfood-31 rulings 2 to 4, for the Codex reviewer, through Program: with
// (`codex-cli 0.174.0`, `gpt-6-sol`) accepted, `gpt-6-sol` configured and
// the fake Codex at 0.174.0, a Codex `review` and a `task review` pass the
// pin step, as `next` shows, and launch with `-m gpt-6-sol`; with only
// `codex-cli 0.174.0` accepted (no model) each refuses
// `CodexPinUnverified`, naming the pin as before; with the pair accepted
// and the installed Codex at 0.170.0, each refuses `PinMismatch` in its
// place (after the worktree check's refusal), before launch. With the
// default model each still launches with `-m gpt-6.2-sol`, its whole argv
// v0.3.1's byte for byte; with `gpt-6-sol` the captured argv differs from
// v0.3.1's in the value after `-m` alone (task finding F3).
// Counterexamples: acceptance by version alone; a caller left on the
// profile's model; acceptance skipping the installed-version check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { Review } from "../../src/domain/session.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import { review } from "../../src/program/review.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { defaultCodexModel } from "../../src/domain/codex-model.ts"
import {
  differingIndices,
  reviewArgvV031,
  withModel,
  withReviewProfile,
} from "../fixtures/clients/codex-argv-v031.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { acceptedVersion, verifiedVersion } from "./accepted-pin-harness.ts"
import { checkPassed, withChecks } from "./check-gate-steps.ts"
import {
  launchedArgvs,
  launchedModels,
  offeredModel,
  pairAccepted,
  pairOffInstalled,
  versionOnly,
} from "./codex-model-harness.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import {
  agreesByTag,
  allowed,
  refused,
  stoppedAtAdmission,
} from "./next-order-fixtures.ts"
import { unready } from "./next-order-harness.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { reviewContext, reviewedTask } from "./task-review-fixtures.ts"

/** The refusal of the pin 0.174.0 whose pair no entry accepts. */
const unacceptedRefusal = new CodexPinUnverified({
  configured: acceptedVersion,
  verified: verifiedVersion,
})

/** Where the captured profile arguments start: after `-c` approval. */
const permissionsFrom = 4

/** The profile's three `-c` pairs (dogfood-33 ruling 1). */
const permissionsLength = 6

/**
 * v0.3.1's review argv with the captured `argv`'s final-message file and
 * brief, which change from launch to launch, in their places, and with
 * dogfood-33's profile delta: `--sandbox read-only` dropped and the
 * captured profile, which names the launch's temporary directory,
 * inserted before `-m` (`withReviewProfile`).
 */
const v031Of = (argv: ReadonlyArray<string>) =>
  withReviewProfile(
    reviewArgvV031(
      argv[argv.indexOf("--output-last-message") + 1] ?? "",
      argv.at(-1) ?? "",
    ),
    argv.slice(permissionsFrom, permissionsFrom + permissionsLength),
  )

/**
 * Asserts that each captured argv is v0.3.1's but for the value after
 * `-m`, which is `model` (task finding F3): with the default model, byte
 * for byte; with another, every other flag and its place kept.
 */
const launchedAsV031 = (
  argvs: ReadonlyArray<ReadonlyArray<string>>,
  model: string,
) => {
  expect(argvs).toHaveLength(1)
  for (const argv of argvs) {
    const v031 = v031Of(argv)
    expect(argv).toEqual(withModel(v031, model))
    expect(differingIndices(argv, v031)).toEqual(
      model === defaultCodexModel ? [] : [v031.indexOf("-m") + 1],
    )
  }
}

/** `next`'s `review` line against `review --waive --attest`. */
const reviewAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(Review), (reached) =>
    review(stoppedAtAdmission(harness.context, reached), {
      waive: true,
      attest: true,
    }),
  )

/** `next`'s `task review` line against `task review <task file>`. */
const taskReviewAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(TaskReview), (reached) =>
    taskReview(
      reviewContext({
        ...harness,
        context: stoppedAtAdmission(harness.context, reached),
      }),
      { taskFile: harness.taskFile, includes: [] },
    ),
  )

/** `review --waive --attest` over `harness`, run to its refusal. */
const reviewRun = (harness: Harness) =>
  review(harness.context, { waive: true, attest: true })

/** `task review <task file>` over `harness`, run to its refusal. */
const taskReviewRun = (harness: Harness) =>
  taskReview(reviewContext(harness), {
    taskFile: harness.taskFile,
    includes: [],
  })

/** A Codex review owed on a checked tree, its rules otherwise passing. */
const reviewOwed = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    return harness
  })

const reviewUnderPair = (base: Harness) =>
  Effect.gen(function* () {
    const harness = yield* reviewOwed(base)
    expect(yield* reviewAgrees(pairAccepted(harness))).toEqual(allowed)
    expect(yield* reviewAgrees(versionOnly(harness))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* Effect.flip(reviewRun(versionOnly(harness)))).toEqual(
      unacceptedRefusal,
    )
    expect(yield* reviewAgrees(pairOffInstalled(harness))).toEqual(
      refused("PinMismatch"),
    )
    expect(yield* reviewAgrees(unready(pairOffInstalled(harness)))).toEqual(
      refused("WorktreeCheckFailed", "PinMismatch"),
    )
    const launchesBefore = harness.client.launches.length
    yield* reviewed(pairAccepted(harness))
    expect(launchedModels(harness).slice(launchesBefore)).toEqual([
      offeredModel,
    ])
    launchedAsV031(launchedArgvs(harness, launchesBefore), offeredModel)
  })

const reviewDefaultModel = (base: Harness) =>
  Effect.gen(function* () {
    const harness = yield* reviewOwed(base)
    const launchesBefore = harness.client.launches.length
    yield* reviewed(harness)
    expect(launchedModels(harness).slice(launchesBefore)).toEqual([
      "gpt-6.2-sol",
    ])
    launchedAsV031(launchedArgvs(harness, launchesBefore), defaultCodexModel)
  })

const taskReviewUnderPair = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    expect(yield* taskReviewAgrees(pairAccepted(harness))).toEqual(allowed)
    expect(yield* taskReviewAgrees(versionOnly(harness))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* Effect.flip(taskReviewRun(versionOnly(harness)))).toEqual(
      unacceptedRefusal,
    )
    expect(yield* taskReviewAgrees(pairOffInstalled(harness))).toEqual(
      refused("PinMismatch"),
    )
    expect(yield* taskReviewAgrees(unready(pairOffInstalled(harness)))).toEqual(
      refused("WorktreeCheckFailed", "PinMismatch"),
    )
    expect(harness.client.launches).toEqual([])
    yield* reviewedTask(pairAccepted(harness), codexReviewClean)
    expect(launchedModels(harness)).toEqual([offeredModel])
    launchedAsV031(launchedArgvs(harness), offeredModel)
  })

const taskReviewDefaultModel = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* reviewedTask(harness, codexReviewClean)
    expect(launchedModels(harness)).toEqual(["gpt-6.2-sol"])
    launchedAsV031(launchedArgvs(harness), defaultCodexModel)
  })

describe("a Codex review under an accepted pair (rulings 2 to 4)", () => {
  it.effect(
    "passes with the pair, launches gpt-6-sol; version alone is refused",
    () => withHarness({ repository: true }, reviewUnderPair),
    repositoryHarnessMillis,
  )
  it.effect(
    "launches the verified model by default",
    () => withHarness({ repository: true }, reviewDefaultModel),
    repositoryHarnessMillis,
  )
})

describe("task review under an accepted pair (rulings 2 to 4)", () => {
  it.effect(
    "passes with the pair, launches gpt-6-sol; version alone is refused",
    () => withHarness({}, taskReviewUnderPair),
  )
  it.effect("launches the verified model by default", () =>
    withHarness({}, taskReviewDefaultModel),
  )
})
