// Dogfood-32 ruling 4, the reviews that print no incomplete notice,
// through the CLI's `main`: a marker inside a fence or a quote in a review
// that is `Unclassified` for a malformed stream (so the outcome cannot
// hide a notice parser that reads such a marker); and reviews that end
// `ChangesRequested` or `Success`. The reviews that print one are in
// review-incomplete-cli.test.ts and, since owner ruling R5 of dogfood-33,
// which prints the notice for a real marker in a malformed stream,
// review-incomplete-marked-cli.test.ts. Owner ruling R8 moved the real
// marker in a crashed run and in one cut off by the usage limit to
// review-incomplete-outcome-cli.test.ts, which expects the notice.
// Counterexamples: the line from a quoted or fenced marker; the notice
// for a usable review.
//
// Regression guards against the new code, no base stub: each passes at
// the base, which prints no notice at all.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  ChangesRequested,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { printedAttempt, printedTaskReview } from "./launch-output-fixtures.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  fencedMessage,
  findingMessage,
  implemented,
  malformedCodex,
  orderedCli,
  quotedMessage,
  review,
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
  it.effect("for ChangesRequested and Success", usableReviews, endToEndMillis)
})
