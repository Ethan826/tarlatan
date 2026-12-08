// A review that says it stopped (dogfood-26 ruling 11): through Program,
// a Codex and a Claude review whose final message holds the marker
// `Review incomplete: <reason>` before an empty or a non-empty findings
// block are `Unclassified`, record no findings, publish no draft, leave
// the attempt unusable, and stand as no gate. A task review so ended
// records the same. The marker in a fence is no marker: that review
// passes. Counterexample: `Success` on a stopped review.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import type { Scope } from "effect"
import { existsSync } from "node:fs"
import { FindingsRecorded } from "../../src/domain/events.ts"
import { Success, Unclassified } from "../../src/domain/outcomes.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import {
  incompleteEmptyBlock,
  incompleteWithFindings,
  markerInFence,
} from "../fixtures/clients/review-incomplete-messages.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import {
  afterImplement,
  draftPathOf,
  eventsWhere,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { reviewedTask } from "./task-review-fixtures.ts"
import { lastRecord } from "./task-review-main-fixtures.ts"

/** The state after the review: awaiting its handoff, unusable, no gate. */
const unusableNoGate = (harness: Harness) =>
  Effect.gen(function* () {
    const { state } = foldSession(yield* eventsOf(harness))
    expect(Schema.is(AwaitingHandoff)(state)).toBe(true)
    if (!Schema.is(AwaitingHandoff)(state)) return
    expect(state.usable).toBe(false)
    expect(state.session.standingGate).toEqual(Option.none())
    expect(yield* eventsWhere(harness, Schema.is(FindingsRecorded))).toEqual([])
    expect(existsSync(yield* draftPathOf(harness))).toBe(false)
  })

const codexStopped = (message: string) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, codexReview(message))
    expect(recorded.outcome).toEqual(new Unclassified())
    yield* unusableNoGate(harness)
  })

const claudeStopped = (script: ClientScript) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewedWith(harness, claudeWhole, script)
    expect(recorded.outcome).toEqual(new Unclassified())
    yield* unusableNoGate(harness)
  })

const fencedPasses = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, codexReview(markerInFence))
    expect(recorded.outcome).toEqual(new Success())
  })

const taskReviewStopped = (message: string) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexReview(message))
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.findings).toEqual(Option.none())
    expect(recorded.files.draft).toEqual(Option.none())
  })

/** A session harness with a repository. */
const inRepository = <E>(
  steps: (harness: Harness) => Effect.Effect<void, E, Scope.Scope>,
) => withHarness({ repository: true }, steps)

describe("a review marked incomplete (dogfood-26 ruling 11)", () => {
  it.effect(
    "is Unclassified for Codex with an empty block",
    () => inRepository(codexStopped(incompleteEmptyBlock)),
    repositoryHarnessMillis,
  )
  it.effect(
    "is Unclassified for Codex with a valid non-empty block",
    () => inRepository(codexStopped(incompleteWithFindings)),
    repositoryHarnessMillis,
  )
  it.effect(
    "is Unclassified for Claude with an empty block",
    () => inRepository(claudeStopped(claudeReview(incompleteEmptyBlock))),
    repositoryHarnessMillis,
  )
  it.effect(
    "is Unclassified for Claude with a valid non-empty block",
    () => inRepository(claudeStopped(claudeReview(incompleteWithFindings))),
    repositoryHarnessMillis,
  )
  it.effect(
    "passes when the line stands inside a fence",
    () => inRepository(fencedPasses),
    repositoryHarnessMillis,
  )
  it.effect("is Unclassified for a task review, with no draft", () =>
    withHarness({}, taskReviewStopped(incompleteEmptyBlock)),
  )
  it.effect("is Unclassified for a task review with a non-empty block", () =>
    withHarness({}, taskReviewStopped(incompleteWithFindings)),
  )
})
