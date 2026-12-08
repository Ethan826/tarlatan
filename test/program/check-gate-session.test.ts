// The check gate is per session through Program (dogfood-27 ruling 1, P4;
// coordinator ruling R3; correction finding F9): an earlier session checks
// a tree and is abandoned; the next session, opened on the same worktree,
// reaches that exact tree again (its implementer writes what is already
// there), and its review is refused with exactly `CheckRequired` naming it,
// the log unchanged. Once the new session checks the tree, the review runs.
// Counterexample: a gate that counts another session's check of the tree.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { CloseKinds, Review } from "../../src/domain/session.ts"
import { closeSession } from "../../src/program/session.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  checkPassed,
  currentTreeOf,
  refusedExactly,
  requiredOn,
  withChecks,
} from "./check-gate-steps.ts"
import { reviewCommand } from "./gate-steps.ts"
import {
  afterImplement,
  implemented,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { open } from "./session-steps.ts"

const earlierSessionsCheck = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const earlier = yield* sessionIdOf(harness)
    const check = yield* checkPassed(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "dropped",
    })
    yield* open(harness)
    yield* implemented(harness)
    expect(yield* sessionIdOf(harness)).not.toBe(earlier)
    expect(yield* currentTreeOf(harness)).toBe(check.tree)
    yield* refusedExactly(harness, reviewCommand(harness, new Review()), [
      requiredOn(check.tree),
    ])
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
  })

describe("the check gate is per session (correction F9)", () => {
  it.effect(
    "refuses a review on a tree only an earlier session checked",
    () => withHarness({ repository: true }, earlierSessionsCheck),
    repositoryHarnessMillis,
  )
})
