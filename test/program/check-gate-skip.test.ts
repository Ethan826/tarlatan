// Nothing skips the check gate, and nothing gates without `checks`
// (dogfood-27 ruling 1). Under Codex's quota hold, `review --waive` is
// refused with exactly `CheckRequired`; an owed gate review after `tl
// change` to a new, unchecked tree is refused and runs once that tree is
// checked. Guards: the owed gate review after a passing since-last review
// on an unchanged, checked tree runs with no new check; with the block
// removed after a check, review and close run and close prints today's
// bytes, also with the checked tree still current, where the brief holds
// no section (correction finding F7); a configured, unchecked session
// closes `--abandoned`.
// Counterexamples: `--waive` passing the gate; a gate wired only to
// ordinary reviews; a check demanded per review; a gate or a close key
// wired without configuration.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations, CloseKinds, Review } from "../../src/domain/session.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { FinishedClose } from "../../src/program/close-batch.ts"
import { closeSession } from "../../src/program/session.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import {
  checkPassed,
  currentTreeOf,
  editLogged,
  refusedExactly,
  requiredOn,
  withChecks,
} from "./check-gate-steps.ts"
import {
  claudeSinceLast,
  claudeWhole,
  reviewCommand,
  reviewedWith,
} from "./gate-steps.ts"
import {
  afterImplement,
  corrected,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, quotaHold } from "./session-steps.ts"

/** A flagless review with `--waive`, no reviewer queued. */
const plainReview = (harness: Harness) => reviewCommand(harness, new Review())

const waiveDoesNotSkip = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* append(harness, [quotaHold(Clients.Codex)])
    const tree = yield* currentTreeOf(harness)
    yield* refusedExactly(harness, plainReview(harness), [requiredOn(tree)])
  })

const owedGateAfterChange = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    const logged = yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* refusedExactly(harness, plainReview(harness), [
      requiredOn(logged.to),
    ])
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
  })

const owedGateOnCheckedTree = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    yield* checkPassed(harness)
    yield* reviewedWith(harness, claudeSinceLast, claudeReviewClean)
    yield* reviewed(harness, codexReviewClean)
  })

/** The close's one document with no `check` key, as before slice G. */
const todaysClose = (sessionId: string) =>
  "{\n" +
  '  "_tag": "SessionClosed",\n' +
  `  "sessionId": "${sessionId}",\n` +
  `  "how": "${CloseKinds.Finished}",\n` +
  '  "note": "done",\n' +
  `  "attests": "${Attestations.QuiescenceAndInspection}",\n` +
  '  "postReviewChanges": []\n' +
  "}"

const blockRemoved = (base: Harness) =>
  Effect.gen(function* () {
    const configured = withChecks(base)
    yield* afterImplement(configured)
    yield* checkPassed(configured)
    const harness = withChecks(base, Option.none())
    yield* editLogged(harness, "owner.txt", "Unchecked.\n")
    yield* reviewed(harness, codexReviewClean)
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(todaysClose(yield* sessionIdOf(harness)))
  })

/**
 * The block removed with the checked tree still current (correction
 * finding F7): the brief has no section and close prints today's bytes,
 * though a `Passed` stands on the final tree in the log.
 */
const blockRemovedOnCheckedTree = (base: Harness) =>
  Effect.gen(function* () {
    const configured = withChecks(base)
    yield* afterImplement(configured)
    const check = yield* checkPassed(configured)
    const harness = withChecks(base, Option.none())
    expect(yield* currentTreeOf(harness)).toBe(check.tree)
    yield* reviewed(harness, codexReviewClean)
    const intent = yield* launchedAt(harness, Roles.Reviewer, 0)
    expect(yield* briefOf(harness, intent)).not.toContain("Checks on this tree")
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(todaysClose(yield* sessionIdOf(harness)))
  })

const abandonedUnchecked = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const closed = yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "dropped",
    })
    expect(closed.how).toBe(CloseKinds.Abandoned)
  })

describe("nothing skips the check gate (dogfood-27 ruling 1)", () => {
  it.effect(
    "refuses review --waive under a quota hold with CheckRequired",
    () => withHarness({ repository: true }, waiveDoesNotSkip),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses the owed gate review of a changed tree until it is checked",
    () => withHarness({ repository: true }, owedGateAfterChange),
    repositoryHarnessMillis,
  )
  it.effect(
    "guard: runs the owed gate review on an unchanged, checked tree",
    () => withHarness({ repository: true }, owedGateOnCheckedTree),
    repositoryHarnessMillis,
  )
})

describe("guard: no gate without checks (dogfood-27 ruling 1)", () => {
  it.effect(
    "runs review and close as before once the block is removed",
    () => withHarness({ repository: true }, blockRemoved),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows no section and no close key on a checked tree once removed",
    () => withHarness({ repository: true }, blockRemovedOnCheckedTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "closes a configured, unchecked session --abandoned",
    () => withHarness({ repository: true }, abandonedUnchecked),
    repositoryHarnessMillis,
  )
})
