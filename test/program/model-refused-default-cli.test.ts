// Dogfood-31 ruling 6's regression guards, through the CLI's `main`
// without `--follow` (task finding F5): with the default configuration (no
// `models`, no `acceptedPins`) and a fake Codex that prints Codex
// 0.174.0's captured refusal and exits 1, a session `review` and a `task
// review` each exit 0, print their result, record `Unclassified` and print
// the same through `await`, exactly as before detection. The
// configuration is one the base decoder reads, so these need no base
// stub. Counterexample: detection changing a refused run's status, stdout
// or outcome.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { printedAttempt, printedTaskReview } from "./launch-output-fixtures.ts"
import { refusingCodex } from "./model-refused-cli-fixtures.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { type CliRun, withLayout } from "./production-harness-layout.ts"
import { cli, openedSession, succeeded } from "./production-harness-run.ts"

/** Asserts that `await <opId>` exits 0 printing exactly `run`'s stdout. */
const awaitedSame = (awaited: CliRun, run: CliRun) => {
  expect(awaited.status).toBe(0)
  expect(awaited.out.join("\n")).toBe(run.out.join("\n"))
}

const sessionReviewUnchanged = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      script(`${layout.bin}/codex`, refusingCodex)
      const run = yield* cli(
        layout,
        ["review", "--waive", "--attest"],
        withHome(layout),
      )
      const recorded = yield* printedAttempt(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      awaitedSame(yield* cli(layout, ["await", recorded.opId]), run)
    }),
  )

const taskReviewUnchanged = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      script(`${layout.bin}/codex`, refusingCodex)
      const run = yield* cli(
        layout,
        ["task", "review", layout.taskFile],
        withHome(layout),
      )
      const recorded = yield* printedTaskReview(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      awaitedSame(yield* cli(layout, ["await", recorded.opId]), run)
    }),
  )

describe("a refused default model's result (guard, ruling 6)", () => {
  it.effect(
    "a session review prints and records as before",
    sessionReviewUnchanged,
    endToEndMillis,
  )
  it.effect(
    "a task review prints and records as before",
    taskReviewUnchanged,
    endToEndMillis,
  )
})
