// `next` against the actual command through Program with a check that timed
// out (dogfood-35, task review F6): on a timeout-only history `next` allows
// `check` and refuses `review` and `close --finished` with `CheckRequired`,
// as the commands do; after a later completed check, `check` is refused
// `AlreadyChecked` and `review` runs; after a later waiver instead, `review`
// runs. `next` has no waive line, so `tl check waive`'s admission is in
// check-timed-out.test.ts. New behavior, failing on the base, where the
// timed-out check satisfies the gate and refuses a check. Counterexamples:
// `next` and the command disagreeing; the timeout read as completed.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Review } from "../../src/domain/session.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  agreesWithRun,
  checkAdmittedOnly,
  lines,
} from "./check-gate-next-parity.ts"
import { checkFailed, checkWaived, withChecks } from "./check-gate-steps.ts"
import { checkTimedOut } from "./check-timed-out-steps.ts"
import { reviewCommand } from "./gate-steps.ts"
import { afterImplement, finished, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Refused for exactly `names`, as compared. */
const refused = (...names: ReadonlyArray<string>) => ({ refused: names })

/** Allowed, as compared. */
const allowed = { allowed: true }

/** The three lines over `status`, each against its command's run. */
const parity = (harness: Harness, status: StatusContext) => ({
  check: (
    run = (reached: { value: boolean }) =>
      checkAdmittedOnly(harness, status, reached),
  ) => agreesWithRun(harness, status, lines.check, run),
  review: (run = () => reviewCommand(harness, new Review())) =>
    agreesWithRun(harness, status, lines.review, run),
  close: (run = () => finished(harness)) =>
    agreesWithRun(harness, status, lines.close, run),
})

/** A review that launches, with a clean reviewer queued. */
const takenReview = (harness: Harness) => () =>
  reviewed(harness, codexReviewClean)

const untilLaterCheck = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    const at = parity(harness, harness.status)
    yield* afterImplement(harness)
    yield* checkTimedOut(harness)
    expect(yield* at.review()).toEqual(refused("CheckRequired"))
    expect(yield* at.close()).toEqual(refused("WrongState", "CheckRequired"))
    expect(yield* at.check()).toEqual(allowed)
    expect(yield* at.check(() => checkFailed(harness))).toEqual(allowed)
    expect(yield* at.check()).toEqual(refused("AlreadyChecked"))
    expect(yield* at.review(takenReview(harness))).toEqual(allowed)
  })

const untilWaiver = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    const at = parity(harness, harness.status)
    yield* afterImplement(harness)
    yield* checkTimedOut(harness)
    expect(yield* at.review()).toEqual(refused("CheckRequired"))
    yield* checkWaived(harness)
    expect(yield* at.check()).toEqual(allowed)
    expect(yield* at.review(takenReview(harness))).toEqual(allowed)
  })

describe("next with a timed-out check (dogfood-35, F6)", () => {
  it.effect(
    "agrees with the commands until a later completed check",
    () => withHarness({ repository: true }, untilLaterCheck),
    repositoryHarnessMillis,
  )
  it.effect(
    "agrees with the commands until a waiver",
    () => withHarness({ repository: true }, untilWaiver),
    repositoryHarnessMillis,
  )
})
