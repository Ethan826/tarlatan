// A launch cut off by Claude's usage limit, over a real repository
// (dogfood-13). The attempt is `RateLimited` with the rejected windows,
// `status` reports it with the `back-up` that goes on, and that back-up
// restores the preceding step's tree and, without `--keep-count`, refunds
// the correction, as it did before this change; with `--keep-count` the
// correction stays counted. A successful attempt reports none. Status's
// report of a rate-limited review is checked here on a reviewer attempt
// seeded `RateLimited` in the log; since dogfood-25 a Codex review cut off
// by its usage limit records one (codex-usage-limit-review.test.ts).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { BackUpToAttempt, Finished, Intended } from "../../src/domain/events.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { RateLimited } from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import { Windows } from "../../src/domain/window.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { status } from "../../src/program/status.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { claudeUsageLimit } from "../fixtures/clients/claude-usage-limit.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  eventsWhere,
  implemented,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, opened, tranche } from "./session-steps.ts"

/**
 * The text the implementer leaves in `greeting.txt`, which the review was
 * handed.
 */
const implementedGreeting = "Hello, world.\n"

/** A cut-off corrector that had already half-edited `greeting.txt`. */
const cutOffCorrector: ClientScript = {
  ...claudeUsageLimit,
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Hello, A")
  },
}

/** The text of `greeting.txt` in the worktree. */
const greeting = (harness: Harness) =>
  readFileSync(`${harness.worktree.path}/greeting.txt`, "utf8")

/**
 * The `index`th attempt launched in `role`, from 0; the test fails when there
 * is none.
 */
const launchedAt = (harness: Harness, role: Role, index: number) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(Intended)), (intents) =>
    Effect.fromOption(
      Arr.get(
        Arr.filter(intents, (intent) => intent.step.role === role),
        index,
      ),
    ),
  )

/** The open session's facts now; the test fails when none is open. */
const sessionNow = (harness: Harness) =>
  Effect.flatMap(
    eventsOf(harness),
    (events): Effect.Effect<OpenSession, unknown> =>
      Effect.fromOption(openSessionOf(foldSession(events).state)),
  )

const implementationCutOff = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implemented(harness, claudeUsageLimit)
    expect(recorded.outcome).toEqual(
      new RateLimited({ windows: [Windows.FiveHour] }),
    )
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    expect((yield* status(harness.status)).rateLimited).toEqual(
      Option.some({
        opId: implementation.opId,
        role: Roles.Implementer,
        windows: [Windows.FiveHour],
        backUp: "back-up open --note <reason> --attest",
      }),
    )
  })

/**
 * The reviewer attempt seeded as cut off: weekly and five-hour windows
 * rejected.
 */
const cutOffReviewId = OpId.make("op-review-cut-off")

/**
 * Implements, then seeds a reviewer attempt that finished `RateLimited`; status
 * names it with a back-up to the implementation.
 */
const reviewCutOff = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* append(harness, [
      new Intended({
        opId: cutOffReviewId,
        tranche,
        step: { role: Roles.Reviewer, round: 0 },
        baseRevision: harness.base,
        grantId: GrantId.make("g-review-cut-off"),
        client: Clients.Codex,
        waiverId: Option.none(),
      }),
      new Finished({
        opId: cutOffReviewId,
        outcome: new RateLimited({
          windows: [Windows.FiveHour, Windows.Weekly],
        }),
        endedAt: 1,
      }),
    ])
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    expect((yield* status(harness.status)).rateLimited).toEqual(
      Option.some({
        opId: cutOffReviewId,
        role: Roles.Reviewer,
        windows: [Windows.FiveHour, Windows.Weekly],
        backUp: `back-up ${implementation.opId} --note <reason> --attest`,
      }),
    )
  })

/**
 * Implements, reviews with findings and runs a correction the usage limit cuts
 * off; returns the review.
 */
const correctionCutOff = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    expect((yield* status(harness.status)).rateLimited).toEqual(Option.none())
    const recorded = yield* corrected(harness, cutOffCorrector)
    expect(recorded.outcome).toEqual(
      new RateLimited({ windows: [Windows.FiveHour] }),
    )
    expect((yield* sessionNow(harness)).corrections).toBe(1)
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    const correction = yield* launchedAt(harness, Roles.Corrector, 0)
    expect((yield* status(harness.status)).rateLimited).toEqual(
      Option.some({
        opId: correction.opId,
        role: Roles.Corrector,
        windows: [Windows.FiveHour],
        backUp: `back-up ${review.opId} --note <reason> --attest`,
      }),
    )
    return review
  })

/**
 * The owner's back-up to `review`, as status named it, with `--keep-count` when
 * `keepCount`.
 */
const backedUpToReview = (
  harness: Harness,
  review: Intended,
  keepCount: boolean,
) =>
  backUp(harness.context, {
    target: new BackUpToAttempt({ opId: review.opId }),
    keepCount,
    note: "The usage limit cut the correction off.",
    attest: true,
  })

const backUpRefunds = (harness: Harness) =>
  Effect.gen(function* () {
    const review = yield* correctionCutOff(harness)
    yield* backedUpToReview(harness, review, false)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect((yield* sessionNow(harness)).corrections).toBe(0)
    expect((yield* status(harness.status)).rateLimited).toEqual(Option.none())
  })

const keepCountStillCounts = (harness: Harness) =>
  Effect.gen(function* () {
    const review = yield* correctionCutOff(harness)
    yield* backedUpToReview(harness, review, true)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect((yield* sessionNow(harness)).corrections).toBe(1)
  })

const successReportsNone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness)
    expect((yield* status(harness.status)).rateLimited).toEqual(Option.none())
  })

describe("a launch cut off by the usage limit", () => {
  it.effect(
    "an implementation is RateLimited, and status names it with a " +
      "back-up to the open",
    () => withHarness({ repository: true }, implementationCutOff),
    repositoryHarnessMillis,
  )
  it.effect(
    "status names a review recorded RateLimited with a back-up to the " +
      "implementation",
    () => withHarness({ repository: true }, reviewCutOff),
    repositoryHarnessMillis,
  )
  it.effect(
    "a correction is RateLimited, and the back-up status names restores " +
      "the review's tree and refunds it",
    () => withHarness({ repository: true }, backUpRefunds),
    repositoryHarnessMillis,
  )
  it.effect(
    "with --keep-count the back-up still restores the tree and keeps the " +
      "correction counted",
    () => withHarness({ repository: true }, keepCountStillCounts),
    repositoryHarnessMillis,
  )
  it.effect(
    "status reports none after a successful implementation",
    () => withHarness({ repository: true }, successReportsNone),
    repositoryHarnessMillis,
  )
})
