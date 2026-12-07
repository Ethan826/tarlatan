// `status` shows a departure on its attempt (dogfood-23 owner ruling 19):
// the review launched with `--client claude --reason` carries its
// `ClientChosen`, reason included, in the printed report; a flagless review
// carries none.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Roles } from "../../src/domain/roles.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { status } from "../../src/program/status.ts"
import { StatusReport } from "../../src/program/status-report.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { claudeWhole, departureReason, reviewedWith } from "./gate-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The review attempts of the status report's open session. */
const reviewsIn = (harness: Harness) =>
  Effect.gen(function* () {
    const report = yield* status(harness.status)
    const session = yield* Effect.fromOption(openSessionOf(report.state))
    const reviews = Arr.filter(
      session.attempts,
      (attempt) => attempt.intent.step.role === Roles.Reviewer,
    )
    const printed = JSON.stringify(
      yield* Schema.encodeUnknownEffect(StatusReport)(report),
    )
    return { reviews, printed }
  })

const departureShown = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    const { reviews, printed } = yield* reviewsIn(harness)
    const chosen = Option.flatMap(Arr.head(reviews), (r) => r.chosen)
    expect(Option.map(chosen, (c) => [c.chosen.client, c.reason])).toEqual(
      Option.some([Clients.Claude, departureReason]),
    )
    expect(printed).toContain(departureReason)
  })

const flaglessShowsNone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, codexReviewClean)
    const { reviews } = yield* reviewsIn(harness)
    expect(Arr.map(reviews, (r) => Option.isNone(r.chosen))).toEqual([true])
  })

describe("status and a departure", () => {
  it.effect(
    "shows a departure's ClientChosen, reason included, on its attempt",
    () => withHarness({ repository: true }, departureShown),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows no departure for a flagless review",
    () => withHarness({ repository: true }, flaglessShowsNone),
    repositoryHarnessMillis,
  )
})
