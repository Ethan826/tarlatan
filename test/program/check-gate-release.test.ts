// Sessions open when slice G lands (dogfood-27 ruling 4), from two logs: one
// a build before format 5 wrote, at store version 4, and one the slice F
// build wrote, at 5. A session awaiting close is refused `close --finished`
// with `CheckRequired`, the store's version and log unchanged, then closes
// after `tl check`, whose first append promotes the version-4 store to 5; a
// session awaiting correction corrects with no check, then its review asks
// for `tl check`; a log holding a slice F `Passed` on the current tree
// passes, and status reads it as before. No marker, migration or event.
// Counterexamples: a marker or migration; a silent promotion on refusal.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Review } from "../../src/domain/session.ts"
import { statusObserved } from "../../src/program/status.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  atVersionFive,
  atVersionFour,
  storeNow,
} from "./check-gate-release-fixtures.ts"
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
  corrected,
  finished,
  reviewed,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

const awaitingCloseAtFour = (base: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(base)
    yield* reviewed(base, codexReviewClean)
    const store = yield* atVersionFour(base)
    const harness = withChecks(store.harness)
    const before = yield* storeNow(store)
    expect(before.version).toBe(4)
    const tree = yield* currentTreeOf(harness)
    yield* refusedExactly(harness, finished(harness), [requiredOn(tree)])
    expect(yield* storeNow(store)).toEqual(before)
    yield* checkPassed(harness)
    expect((yield* storeNow(store)).version).toBe(5)
    yield* finished(harness)
  })

const awaitingCorrectionAtFour = (base: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(base)
    yield* reviewed(base)
    const store = yield* atVersionFour(base)
    const harness = withChecks(store.harness)
    yield* corrected(harness)
    const tree = yield* currentTreeOf(harness)
    const plain = reviewCommand(harness, new Review())
    yield* refusedExactly(harness, plain, [requiredOn(tree)])
  })

const slicePassedAtFive = (base: Harness) =>
  Effect.gen(function* () {
    const configured = withChecks(base)
    yield* afterImplement(configured)
    yield* checkPassed(configured)
    const before = yield* statusObserved(configured.status)
    const store = yield* atVersionFive(configured)
    const harness = withChecks(store.harness)
    const after = yield* statusObserved(harness.status)
    expect(after.report).toEqual(before.report)
    yield* reviewed(harness, codexReviewClean)
  })

describe("sessions open when the release lands (dogfood-27 ruling 4)", () => {
  it.effect(
    "refuses close at version 4 with nothing written, closes after a check",
    () => withHarness({ repository: true }, awaitingCloseAtFour),
    repositoryHarnessMillis,
  )
  it.effect(
    "corrects at version 4 with no check, then asks for one to review",
    () => withHarness({ repository: true }, awaitingCorrectionAtFour),
    repositoryHarnessMillis,
  )
  it.effect(
    "passes on a slice F Passed at version 5, status as before",
    () => withHarness({ repository: true }, slicePassedAtFive),
    repositoryHarnessMillis,
  )
})
