// Dogfood-29 rulings 3 and 4, for the Codex reviewer, through Program:
// with `pins.codex` 0.174.0 accepted and the fake Codex at 0.174.0, a
// Codex `review` and `task review` pass the pin step, and `next`'s line is
// allowed, each compared with the command run (next-order-fixtures.ts);
// unaccepted, both refuse `CodexPinUnverified` alone, its fields
// unchanged, even against a competing refusal of the rules
// (`WorktreeCheckFailed`), as at 761b8ba. The installed-version check is
// untouched: a guard with the verified pin and Codex 0.174.0 installed,
// then the accepted pin with Codex 0.170.0 installed, each refuse
// `PinMismatch` after the worktree check's refusal and before a missing
// login. Counterexamples: acceptance wired to the editing profile only;
// `reviewerPinRefusals` left on the verified version; acceptance that
// skips, replaces or reorders the installed-version check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { Review } from "../../src/domain/session.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import { review } from "../../src/program/review.ts"
import { taskReview } from "../../src/program/task-review.ts"
import {
  accepted,
  acceptedEntry,
  acceptedVersion,
  codexAt,
  unaccepted,
  verifiedVersion,
} from "./accepted-pin-harness.ts"
import { checkPassed, withChecks } from "./check-gate-steps.ts"
import { afterImplement } from "./handoff-steps.ts"
import {
  agreesByTag,
  allowed,
  refused,
  stoppedAtAdmission,
} from "./next-order-fixtures.ts"
import { loginRemoved, loginRestored, unready } from "./next-order-harness.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { reviewContext } from "./task-review-fixtures.ts"

/** The refusal of the pin 0.174.0 that no entry accepts. */
const unacceptedRefusal = new CodexPinUnverified({
  configured: acceptedVersion,
  verified: verifiedVersion,
})

/** The verified pin, the installed Codex at 0.174.0: a guard. */
const verifiedOffInstalled = (harness: Harness) =>
  codexAt(harness, verifiedVersion, [], acceptedVersion)

/** The accepted pin 0.174.0, the installed Codex at 0.170.0. */
const acceptedOffInstalled = (harness: Harness) =>
  codexAt(harness, acceptedVersion, [acceptedEntry], verifiedVersion)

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

/** `review --waive --attest` over `harness`, run to its refusal. */
const reviewRun = (harness: Harness) =>
  review(harness.context, { waive: true, attest: true })

/**
 * `next`'s `task review` line against `task review <task file>` over
 * `harness`, the command stopped once it draws its operation's id.
 */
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

/** `task review <task file>` over `harness`, run to its refusal. */
const taskReviewRun = (harness: Harness) =>
  taskReview(reviewContext(harness), {
    taskFile: harness.taskFile,
    includes: [],
  })

/**
 * The installed-version check in its place for one command, judged by
 * `agrees`, over `variant` of `harness`: `PinMismatch` alone; after the
 * worktree check's refusal; and alone with the Codex login missing, which
 * only preparation, later, would refuse.
 */
const pinMismatchInPlace = (
  harness: Harness,
  variant: (harness: Harness) => Harness,
  agrees: (harness: Harness) => ReturnType<typeof reviewAgrees>,
) =>
  Effect.gen(function* () {
    expect(yield* agrees(variant(harness))).toEqual(refused("PinMismatch"))
    expect(yield* agrees(unready(variant(harness)))).toEqual(
      refused("WorktreeCheckFailed", "PinMismatch"),
    )
    yield* loginRemoved(harness)
    expect(yield* agrees(variant(harness))).toEqual(refused("PinMismatch"))
    yield* loginRestored(harness)
  })

/** A Codex review owed on a checked tree, its rules otherwise passing. */
const reviewOwed = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    return harness
  })

const reviewUnderAcceptance = (base: Harness) =>
  Effect.gen(function* () {
    const harness = yield* reviewOwed(base)
    expect(yield* reviewAgrees(accepted(harness))).toEqual(allowed)
    expect(yield* reviewAgrees(unaccepted(harness))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* reviewAgrees(unready(unaccepted(harness)))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* Effect.flip(reviewRun(unready(unaccepted(harness))))).toEqual(
      unacceptedRefusal,
    )
    expect(yield* reviewAgrees(unready(accepted(harness)))).toEqual(
      refused("WorktreeCheckFailed"),
    )
  })

const reviewInstalledCheck = (base: Harness) =>
  Effect.gen(function* () {
    const harness = yield* reviewOwed(base)
    yield* pinMismatchInPlace(harness, verifiedOffInstalled, reviewAgrees)
    yield* pinMismatchInPlace(harness, acceptedOffInstalled, reviewAgrees)
  })

const taskReviewUnderAcceptance = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    expect(yield* taskReviewAgrees(accepted(harness))).toEqual(allowed)
    expect(yield* taskReviewAgrees(unaccepted(harness))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* taskReviewAgrees(unready(unaccepted(harness)))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(
      yield* Effect.flip(taskReviewRun(unready(unaccepted(harness)))),
    ).toEqual(unacceptedRefusal)
    expect(yield* taskReviewAgrees(unready(accepted(harness)))).toEqual(
      refused("WorktreeCheckFailed"),
    )
  })

const taskReviewInstalledCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* pinMismatchInPlace(harness, verifiedOffInstalled, taskReviewAgrees)
    yield* pinMismatchInPlace(harness, acceptedOffInstalled, taskReviewAgrees)
  })

describe("a Codex review under an accepted pin (rulings 3 and 4)", () => {
  it.effect(
    "passes the pin step, as next shows; an unaccepted pin is refused alone",
    () => withHarness({ repository: true }, reviewUnderAcceptance),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps PinMismatch in its place, verified or accepted",
    () => withHarness({ repository: true }, reviewInstalledCheck),
    repositoryHarnessMillis,
  )
})

describe("task review under an accepted pin (rulings 3 and 4)", () => {
  it.effect(
    "passes the pin step, as next shows; an unaccepted pin is refused alone",
    () => withHarness({}, taskReviewUnderAcceptance),
  )
  it.effect("keeps PinMismatch in its place, verified or accepted", () =>
    withHarness({}, taskReviewInstalledCheck),
  )
})
