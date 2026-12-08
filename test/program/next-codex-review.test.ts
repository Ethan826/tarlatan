// Dogfood-28 ruling 2 (inventory #5): `next`'s `review` line judges a
// Codex reviewer's own checks in the command's order, through Program,
// each verdict equal to the command run (next-order-fixtures.ts): the log
// phase first, then the review pin (`CodexPinUnverified` alone, as
// `codexReviewer.verified` stops the command), then the rules on status's
// observations, then, only when they pass, the Codex home as
// `codexReviewer.prepare` judges it: an unsafe existing entry
// `CodexHomeRefused`, a missing login `CodexLoginMissing`, a directory the
// command would create presumed. At the first, a between and the gate
// review, so a fix wired to one slot fails, each with the login missing on
// a safe home where the rest pass (correction 1, F3); a Claude review with
// the Codex login missing is unchanged. Counterexamples: a pin moved ahead
// of the log phase; the login listed beside a rules refusal; status's home
// judgment, which refuses an absent directory; the login suppressed on the
// scheduled review line alone.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { existsSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import type { NextSummary } from "../../src/domain/next.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review } from "../../src/domain/session.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { review } from "../../src/program/review.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { checkPassed, editLogged, withChecks } from "./check-gate-steps.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  reviewed,
} from "./handoff-steps.ts"
import {
  agreesByTag,
  allowed,
  lineOf,
  refused,
  stoppedAtAdmission,
} from "./next-order-fixtures.ts"
import {
  homeNarrowed,
  homeWidened,
  loginRemoved,
  loginRestored,
  pinnedTo,
  unready,
  unverifiedPin,
  userHomeRemoved,
} from "./next-order-harness.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** A real repository with the default schedule (dogfood-24). */
const defaultSchedule = { repository: true, clients: defaultSourcedPolicy }

/**
 * `next`'s `review` line against the flagless `review --waive --attest`
 * over `harness`, the command stopped once admitted.
 */
const reviewAgrees = (harness: Harness) =>
  agreesByTag(harness, harness.status, Schema.is(Review), (reached) =>
    review(stoppedAtAdmission(harness.context, reached), {
      waive: true,
      attest: true,
    }),
  )

/** The client and scope the `review` line of `summary` names, if any. */
const reviewScheduled = (summary: NextSummary) =>
  Option.flatMap(lineOf(summary, Schema.is(Review)), (line) => line.scheduled)

/** The client and scope the `review` line names over `harness`, if any. */
const scheduledOf = (harness: Harness) =>
  Effect.map(summaryOver(harness, harness.status), reviewScheduled)

/** The Codex review on the whole tree, as the `review` line names it. */
const codexWhole = Option.some({
  client: Clients.Codex,
  scope: ReviewScopes.Whole,
})

/**
 * From an unchecked tree where the flagless review is the slot's Codex
 * review, every step of ruling 2 in turn, each against the command.
 */
const inCommandOrder = (harness: Harness) =>
  Effect.gen(function* () {
    expect(yield* scheduledOf(harness)).toEqual(codexWhole)
    const unverified = pinnedTo(harness, unverifiedPin)
    expect(yield* reviewAgrees(unverified)).toEqual(refused("CheckRequired"))
    yield* checkPassed(harness)
    expect(yield* reviewAgrees(unverified)).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* reviewAgrees(unready(unverified))).toEqual(
      refused("CodexPinUnverified"),
    )
    yield* loginRemoved(harness)
    expect(yield* reviewAgrees(unready(harness))).toEqual(
      refused("WorktreeCheckFailed"),
    )
    yield* homeWidened(harness)
    expect(yield* reviewAgrees(harness)).toEqual(refused("CodexHomeRefused"))
    yield* homeNarrowed(harness)
    expect(yield* reviewAgrees(harness)).toEqual(refused("CodexLoginMissing"))
    yield* loginRestored(harness)
    yield* userHomeRemoved(harness)
    expect(yield* reviewAgrees(harness)).toEqual(allowed)
    expect(existsSync(codexHomePaths(harness.dir).home)).toBe(true)
    expect(yield* reviewAgrees(harness)).toEqual(allowed)
  })

/** The first review: Codex after `implement`, the tree unchecked. */
const firstReview = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* inCommandOrder(harness)
  })

/**
 * A review between: under Codex on every round, Codex again after a
 * correction, the corrected tree unchecked.
 */
const betweenReview = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    yield* inCommandOrder(harness)
  })

/**
 * The gate review: under the default schedule, Codex first, a correction,
 * Claude's passing review between, then an owner's edit, so the Codex gate
 * is owed on an unchecked tree.
 */
const gateReview = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness, claudeReviewClean)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    const summary = yield* summaryOver(harness, harness.status)
    expect(summary.gateOwed).toEqual(Option.some(Clients.Codex))
    yield* inCommandOrder(harness)
  })

/**
 * Claude's review between, under the default schedule, with the Codex
 * login missing: allowed, as the command is.
 */
const claudeUnchanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* loginRemoved(harness)
    const scheduled = yield* scheduledOf(harness)
    expect(Option.map(scheduled, (choice) => choice.client)).toEqual(
      Option.some(Clients.Claude),
    )
    expect(yield* reviewAgrees(harness)).toEqual(allowed)
  })

describe("next judges a Codex review in the command's order (ruling 2)", () => {
  it.effect(
    "at the first review",
    () => withHarness({ repository: true }, firstReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "at a review between",
    () => withHarness({ repository: true }, betweenReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "at the gate review",
    () => withHarness(defaultSchedule, gateReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "leaves a Claude review unchanged with the Codex login missing",
    () => withHarness(defaultSchedule, claudeUnchanged),
    repositoryHarnessMillis,
  )
})
