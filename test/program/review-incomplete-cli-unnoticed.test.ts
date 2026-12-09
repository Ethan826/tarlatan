// Dogfood-32 ruling 4, the reviews that print no incomplete notice,
// through the CLI's `main`: a marker inside a fence or a quote in a review
// that is `Unclassified` for a malformed stream (so the outcome cannot
// hide a notice parser that reads such a marker); a real marker in a
// malformed stream, a crashed run or one cut off by the usage limit, where
// another failure decides the outcome first (dogfood-26's precedence); and
// reviews that end `ChangesRequested` or `Success`. The reviews that print
// one are in review-incomplete-cli.test.ts. Counterexamples: the line from
// a quoted or fenced marker; the notice for a marker that is not why the
// review is `Unclassified`.
//
// Regression guards against the new code, no base stub: each passes at
// the base, which prints no notice at all.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  ChangesRequested,
  Crashed,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { printedAttempt, printedTaskReview } from "./launch-output-fixtures.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  crashingCodex,
  fencedMessage,
  findingMessage,
  implemented,
  limitedCodex,
  malformedCodex,
  orderedCli,
  quotedMessage,
  review,
  stoppedMessage,
  taskReviewed,
  unnoticed,
} from "./review-incomplete-cli-fixtures.ts"

/** A session review by `codex` with `message`, and its recorded outcome. */
const sessionReviewWith = (layout: Layout, codex: string, message: string) =>
  Effect.gen(function* () {
    yield* implemented(layout)
    script(`${layout.bin}/codex`, codex)
    const run = yield* orderedCli(layout, review, { FAKE_MESSAGE: message })
    return { run, recorded: yield* printedAttempt(run) }
  })

/** A task review by `codex` with `message`, and its recorded outcome. */
const taskReviewWith = (layout: Layout, codex: string, message: string) =>
  Effect.andThen(
    Effect.sync(() => {
      script(`${layout.bin}/codex`, codex)
    }),
    taskReviewed(layout, message),
  )

const fencedInMalformed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* sessionReviewWith(
        layout,
        malformedCodex,
        fencedMessage,
      )
      expect(recorded.outcome).toEqual(new Unclassified())
      unnoticed(run)
    }),
  )

const quotedInMalformed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* taskReviewWith(
        layout,
        malformedCodex,
        quotedMessage,
      )
      expect(recorded.outcome).toEqual(new Unclassified())
      unnoticed(run)
    }),
  )

const stoppedInMalformed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* sessionReviewWith(
        layout,
        malformedCodex,
        stoppedMessage,
      )
      expect(recorded.outcome).toEqual(new Unclassified())
      unnoticed(run)
    }),
  )

const stoppedInCrash = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* sessionReviewWith(
        layout,
        crashingCodex,
        stoppedMessage,
      )
      expect(recorded.outcome).toEqual(new Crashed({ signal: "SIGKILL" }))
      unnoticed(run)
    }),
  )

const stoppedAtUsageLimit = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* taskReviewWith(
        layout,
        limitedCodex,
        stoppedMessage,
      )
      expect(recorded.outcome).toEqual(new RateLimited({ windows: [] }))
      unnoticed(run)
    }),
  )

const usableReviews = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implemented(layout)
      const changes = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: findingMessage,
      })
      expect((yield* printedAttempt(changes)).outcome).toBeInstanceOf(
        ChangesRequested,
      )
      unnoticed(changes)
      const words = ["task", "review", layout.taskFile]
      const clean = yield* orderedCli(layout, words)
      expect((yield* printedTaskReview(clean)).outcome).toEqual(new Success())
      unnoticed(clean)
    }),
  )

describe("no incomplete notice (dogfood-32 ruling 4)", () => {
  it.effect(
    "for a fenced marker in a malformed stream",
    fencedInMalformed,
    endToEndMillis,
  )
  it.effect(
    "for a quoted marker in a malformed stream",
    quotedInMalformed,
    endToEndMillis,
  )
  it.effect(
    "for a marker in a malformed stream, which decides the outcome first",
    stoppedInMalformed,
    endToEndMillis,
  )
  it.effect("for a marker in a crashed run", stoppedInCrash, endToEndMillis)
  it.effect(
    "for a marker in a run cut off by the usage limit",
    stoppedAtUsageLimit,
    endToEndMillis,
  )
  it.effect("for ChangesRequested and Success", usableReviews, endToEndMillis)
})
