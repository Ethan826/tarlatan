// Dogfood-28 ruling 3 (inventory #6 and #8): `next`'s `task review <task
// file>` line judges the review pin, the hold and the login in the
// command's order, through Program, each verdict equal to the command run
// (next-order-fixtures.ts): the pin first (`CodexPinUnverified` alone, as
// the command checks it before the lock and again under it); then the
// hold on presumed checks (`RestoreHeld` alone, as `requireUnheld` reports
// it); then the rules; then the home and login as `requireLogin` judges
// them: an unsafe existing entry `CodexHomeRefused`, an absent login
// `CodexLoginMissing`. The task file is presumed. Counterexamples:
// `WorktreeCheckFailed` or `HeldBy` beside `RestoreHeld`; the login
// checked before the rules.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { BackUpToOpen } from "../../src/domain/events.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { taskReview } from "../../src/program/task-review.ts"
import {
  agreesByTag,
  allowed,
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
} from "./next-order-harness.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failureHold, opened } from "./session-steps.ts"
import { reviewContext } from "./task-review-fixtures.ts"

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

/** Opens a session, implements, then leaves a restore held. */
const heldRestore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
  })

const pinThenHold = (harness: Harness) =>
  Effect.gen(function* () {
    yield* heldRestore(harness)
    yield* append(harness, [failureHold])
    const failing = unready(harness)
    expect(yield* taskReviewAgrees(pinnedTo(failing, unverifiedPin))).toEqual(
      refused("CodexPinUnverified"),
    )
    expect(yield* taskReviewAgrees(failing)).toEqual(refused("RestoreHeld"))
  })

const rulesThenLogin = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* loginRemoved(harness)
    expect(yield* taskReviewAgrees(unready(harness))).toEqual(
      refused("WorktreeCheckFailed"),
    )
    yield* homeWidened(harness)
    expect(yield* taskReviewAgrees(harness)).toEqual(
      refused("CodexHomeRefused"),
    )
    yield* homeNarrowed(harness)
    expect(yield* taskReviewAgrees(harness)).toEqual(
      refused("CodexLoginMissing"),
    )
    yield* loginRestored(harness)
    expect(yield* taskReviewAgrees(harness)).toEqual(allowed)
  })

describe("next judges task review in the command's order (ruling 3)", () => {
  it.effect("the pin before the hold, the hold alone before the rest", () =>
    withHarness({}, pinThenHold),
  )
  it.effect("the rules before the home, the home before the login", () =>
    withHarness({}, rulesThenLogin),
  )
})
