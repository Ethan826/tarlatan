// Dogfood-32 ruling 4, through the CLI's `main` without `--follow`: a
// review recorded `Unclassified` because its reviewer wrote the marker
// `Review incomplete: <reason>`, its client otherwise clean, prints its
// result on stdout as before (the outcome `Unclassified`, what `await`
// prints for the op), and then, on stderr, exactly one line with the
// reason's first 300 characters and the recovery for its kind: a session
// review (Codex and Claude) names the back-up to the step before it, the
// checks and the review again; a task review names the checks and the
// rerun with `--include`. No findings draft is published. The cases that
// print nothing are in review-incomplete-cli-unnoticed.test.ts.
// Counterexample: the line before stdout.
//
// New behavior, no base stub: at the base the stopped reviews print no
// stderr line, so they fail at `noticedAfterResult`'s count.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { readdirSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import {
  type CliRun,
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { cli } from "./production-harness-run.ts"
import {
  claudeReviewing,
  implemented,
  noticedAfterResult,
  orderedCli,
  review,
  stoppedMessage,
  taskReviewed,
} from "./review-incomplete-cli-fixtures.ts"

/** The recovery of a session review, after the back-up's target. */
const sessionRecovery = [
  "--note <reason> --attest",
  "--keep-count",
  "tl check",
  "tl check waive --note <reason>",
  "tl review --waive --attest",
]

/** Asserts that no findings draft was published in the state directory. */
const noDraft = (layout: Layout) => {
  expect(
    readdirSync(layout.state).filter((name) => name.endsWith("draft.md")),
  ).toEqual([])
}

/** Asserts that `await <opId>` prints exactly the launch's stdout. */
const awaitPrintsSame = (layout: Layout, opId: string, run: CliRun) =>
  Effect.gen(function* () {
    const awaited = yield* cli(layout, ["await", opId])
    expect(awaited.status).toBe(0)
    expect(awaited.out.join("\n")).toBe(run.out.join("\n"))
  })

const codexSessionReviewNoticed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const implementOp = yield* implemented(layout)
      const run = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: stoppedMessage,
      })
      const recorded = yield* printedAttempt(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      noticedAfterResult(run, [
        recorded.opId,
        `tl back-up ${implementOp} --note <reason> --attest`,
        ...sessionRecovery,
      ])
      noDraft(layout)
      yield* awaitPrintsSame(layout, recorded.opId, run)
    }),
  )

const claudeSessionReviewNoticed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, { clients: { reviewer: Clients.Claude } }),
      )
      const implementOp = yield* implemented(layout)
      script(`${layout.bin}/claude`, claudeReviewing(stoppedMessage))
      const run = yield* orderedCli(layout, review)
      const recorded = yield* printedAttempt(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      noticedAfterResult(run, [
        recorded.opId,
        `tl back-up ${implementOp} --note <reason> --attest`,
        ...sessionRecovery,
      ])
      noDraft(layout)
    }),
  )

const taskReviewNoticed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* taskReviewed(layout, stoppedMessage)
      expect(recorded.outcome).toEqual(new Unclassified())
      expect(recorded.findings).toEqual(Option.none())
      expect(recorded.files.draft).toEqual(Option.none())
      noticedAfterResult(run, [
        recorded.opId,
        "run the checks the reviewer could not",
        "tl task review ",
        "--include <file>",
      ])
      expect(run.err.join("\n")).not.toContain("tl back-up")
      yield* awaitPrintsSame(layout, recorded.opId, run)
    }),
  )

describe("an incomplete review explained (dogfood-32 ruling 4)", () => {
  it.effect(
    "a Codex session review prints the reason and the recovery after its " +
      "result",
    codexSessionReviewNoticed,
    endToEndMillis,
  )
  it.effect(
    "a Claude session review prints the reason and the recovery after its " +
      "result",
    claudeSessionReviewNoticed,
    endToEndMillis,
  )
  it.effect(
    "a task review prints the reason and the rerun with --include",
    taskReviewNoticed,
    endToEndMillis,
  )
})
