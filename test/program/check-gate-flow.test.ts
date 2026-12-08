// The check gate through Program with real snapshots and `checks`
// configured (dogfood-27 ruling 1, the task's first row): a first review
// after `implement` is refused with exactly `CheckRequired` naming the
// current tree, and runs after `tl check` or after `tl check waive`;
// `review_pass, hand_edit, change, close --finished` with the gate standing
// is refused with exactly `CheckRequired` naming the changed tree, appending
// nothing, and closes after `tl check`; with the gate owed, `--without-gate
// --note` is refused the same way; `review_changes, overrule, hand_edit,
// change, re-review`, the earlier review's tree checked, is refused and runs
// after `tl check`; an interrupted review retried to the checked tree runs
// on the earlier check. Counterexamples: a gate keyed on any check in the
// session; a close refused by `GateReviewOwed` instead.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { CheckEnded } from "../../src/domain/check-events.ts"
import { Finished } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, Review } from "../../src/domain/session.ts"
import { stepEnded } from "../../src/program/session.ts"
import { launchedAt } from "./back-up-repository-fixtures.ts"
import { failAppendOf, retried } from "./retry-fixtures.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  checkPassed,
  checkWaived,
  currentTreeOf,
  editLogged,
  openSessionNow,
  refusedExactly,
  requiredOn,
  withChecks,
} from "./check-gate-steps.ts"
import {
  claudeWhole,
  closedWithoutGate,
  reviewCommand,
  reviewedWith,
} from "./gate-steps.ts"
import {
  afterImplement,
  eventsWhere,
  finished,
  reviewed,
} from "./handoff-steps.ts"
import { overruled } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** A flagless review with no reviewer queued: it must not launch. */
const plainReview = (harness: Harness) => reviewCommand(harness, new Review())

const firstReviewChecked = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const tree = yield* currentTreeOf(harness)
    yield* refusedExactly(harness, plainReview(harness), [requiredOn(tree)])
    const check = yield* checkPassed(harness)
    expect(check.tree).toBe(tree)
    yield* reviewed(harness, codexReviewClean)
  })

const firstReviewWaived = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const tree = yield* currentTreeOf(harness)
    yield* refusedExactly(harness, plainReview(harness), [requiredOn(tree)])
    yield* checkWaived(harness)
    yield* reviewed(harness, codexReviewClean)
  })

const closeAfterChange = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
    const logged = yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* refusedExactly(harness, finished(harness), [requiredOn(logged.to)])
    const check = yield* checkPassed(harness)
    expect(check.tree).toBe(logged.to)
    const closed = yield* finished(harness)
    expect(closed.how).toBe(CloseKinds.Finished)
  })

const waivedGateAfterChange = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    const logged = yield* editLogged(harness, "owner.txt", "By hand.\n")
    const note = "Codex is out of quota until Monday"
    yield* refusedExactly(harness, closedWithoutGate(harness, note), [
      requiredOn(logged.to),
    ])
    yield* checkPassed(harness)
    const closed = yield* closedWithoutGate(harness, note)
    expect(closed.note).toBe(note)
  })

const reReviewAfterChange = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const first = yield* checkPassed(harness)
    yield* reviewed(harness)
    const session = yield* openSessionNow(harness)
    expect(session.reviewedTree).toEqual(Option.some(first.tree))
    yield* overruled(harness, "F1", "The period is optional.")
    const logged = yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* refusedExactly(harness, plainReview(harness), [
      requiredOn(logged.to),
    ])
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
  })

/**
 * A checked tree, a review whose `Finished` append fails and that the owner
 * then ends (an interrupted review), and `retry`: the restored tree is the
 * checked one, and its review runs on the earlier check, with no check
 * appended since (finding F3 of review mxey853a-cf34g0).
 */
const retriedReviewOnEarlierCheck = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const first = yield* checkPassed(harness)
    failAppendOf(harness, Schema.is(Finished))
    const crashed = yield* Effect.exit(reviewed(harness, codexReviewClean))
    expect(Exit.isFailure(crashed)).toBe(true)
    harness.inject.appendFails = Option.none()
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* stepEnded(harness.context, {
      opId: review.opId,
      grantId: review.grantId,
    })
    yield* retried(harness)
    expect(yield* currentTreeOf(harness)).toBe(first.tree)
    const checks = yield* eventsWhere(harness, Schema.is(CheckEnded))
    expect(checks.map((ended) => ended.opId)).toEqual([first.opId])
    yield* reviewed(harness, codexReviewClean)
  })

describe("the check gate through Program (dogfood-27 ruling 1)", () => {
  it.effect(
    "reviews a retried review's restored tree on its earlier check",
    () => withHarness({ repository: true }, retriedReviewOnEarlierCheck),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a first review until tl check",
    () => withHarness({ repository: true }, firstReviewChecked),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a first review until tl check waive",
    () => withHarness({ repository: true }, firstReviewWaived),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses close --finished on a changed tree until it is checked",
    () => withHarness({ repository: true }, closeAfterChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses close --without-gate on a changed tree until it is checked",
    () => withHarness({ repository: true }, waivedGateAfterChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses the re-review of a changed tree until it is checked",
    () => withHarness({ repository: true }, reReviewAfterChange),
    repositoryHarnessMillis,
  )
})
