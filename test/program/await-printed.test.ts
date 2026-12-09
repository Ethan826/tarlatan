// `tl await <opId>` prints what the launch printed (dogfood-21 owner ruling
// 8), through the CLI's `main` over the production composition with the
// fake clients: an `implement` that succeeds with Claude's cost and a
// `review` that requests changes with Codex's, each launch's stdout equal
// byte for byte to `await`'s for its own op id; likewise one task review.
// The two steps differ in outcome and cost, so an `await` that joined a
// field from the other op, or printed through a second printer, fails here.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import { printedAttempt, printedTaskReview } from "./launch-output-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import { cli, openedSession } from "./production-harness-run.ts"

/** Asserts that `await <opId>` exits 0 and prints exactly `out`. */
const awaitPrints = (
  layout: Layout,
  opId: string,
  out: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const awaited = yield* cli(layout, ["await", opId])
    expect(awaited.status).toBe(0)
    expect(awaited.out.join("\n")).toBe(out.join("\n"))
    expect(awaited.out).toHaveLength(1)
  })

const stepsPrintedAgain = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const implementRun = yield* cli(layout, ["implement", "--waive"])
      const implemented = yield* printedAttempt(implementRun)
      const reviewRun = yield* cli(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout, {
          env: { FAKE_MESSAGE: findings.findingsReviewMessage },
        }),
      )
      const reviewed = yield* printedAttempt(reviewRun)
      expect(implemented.outcome).not.toEqual(reviewed.outcome)
      expect(implemented.cost).not.toEqual(reviewed.cost)
      yield* awaitPrints(layout, implemented.opId, implementRun.out)
      yield* awaitPrints(layout, reviewed.opId, reviewRun.out)
    }),
  )

const taskReviewPrintedAgain = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const run = yield* cli(
        layout,
        ["task", "review", layout.taskFile],
        withHome(layout),
      )
      const recorded = yield* printedTaskReview(run)
      yield* awaitPrints(layout, recorded.opId, run.out)
    }),
  )

describe("await prints the launch's result (dogfood-21 ruling 8)", () => {
  it.effect(
    "for an implement and a review, each its own launch's stdout",
    stepsPrintedAgain,
    endToEndMillis,
  )
  it.effect(
    "for a task review, its own stdout",
    taskReviewPrintedAgain,
    endToEndMillis,
  )
})
