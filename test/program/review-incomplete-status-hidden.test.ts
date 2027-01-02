// Dogfood-32 ruling 4, `status` and a hidden marker (coordinator, ruling
// R2's survivor 8b): a review made `Unclassified` by a malformed Codex
// stream, whose message holds the marker only inside a fence,
// shows no incomplete review in a fresh `status`, though its handoff is
// recorded at its digest. Counterexample: `status` reading the marker with
// a plain pattern match, which a fenced marker passes. Since 0.3.19 a
// quoted marker is one, and `status` shows its reason.
//
// Regression guard against the new code: at the base the report has no
// `incompleteReview`, so each case fails at the key check, as in
// review-incomplete-status.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Formatter, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { IncompleteReviewReport } from "../../src/domain/incomplete-review.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { succeeded } from "./production-harness-run.ts"
import {
  fencedMessage,
  implemented,
  malformedCodex,
  orderedCli,
  quotedMessage,
  review,
  shownReason,
} from "./review-incomplete-cli-fixtures.ts"

/** `status`'s printed report with every key kept. */
const PrintedKeys = Schema.Struct({
  report: Schema.Record(Schema.String, Schema.Unknown),
})

/** `status`'s printed report with only `incompleteReview` kept. */
const PrintedIncomplete = Schema.Struct({
  report: Schema.Struct({ incompleteReview: Schema.Unknown }),
})

/** The `incompleteReview` member a fresh `status` printed. */
const shownIncomplete = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* succeeded(layout, ["status"])
    const text = run.out.join("\n")
    const keys = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedKeys),
    )(text)
    expect(Object.keys(keys.report)).toContain("incompleteReview")
    const printed = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedIncomplete),
    )(text)
    return printed.report.incompleteReview
  })

/** What `status` prints for none. */
const printedNone = Effect.map(
  Schema.encodeEffect(Schema.Option(IncompleteReviewReport))(Option.none()),
  (encoded): unknown => JSON.parse(Formatter.formatJson(encoded, { space: 2 })),
)

/**
 * Implements, then runs a Codex review whose stream is malformed and
 * whose message is `message`; the review is recorded `Unclassified`, and
 * a fresh `status` shows no incomplete review.
 */
const noneForHidden = (message: string) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, { clients: { reviewer: Clients.Codex } }),
      )
      yield* implemented(layout)
      script(`${layout.bin}/codex`, malformedCodex)
      const run = yield* orderedCli(layout, review, { FAKE_MESSAGE: message })
      const recorded = yield* printedAttempt(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      expect(yield* shownIncomplete(layout)).toEqual(yield* printedNone)
    }),
  )

/** As {@link noneForHidden}, with a quoted marker: `status` shows it. */
const shownForQuoted = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, { clients: { reviewer: Clients.Codex } }),
      )
      yield* implemented(layout)
      script(`${layout.bin}/codex`, malformedCodex)
      const run = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: quotedMessage,
      })
      expect((yield* printedAttempt(run)).outcome).toEqual(new Unclassified())
      const shown = yield* shownIncomplete(layout)
      expect(JSON.stringify(shown)).toContain(shownReason)
    }),
  )

describe("status and a hidden marker (dogfood-32 ruling 4, R2)", () => {
  it.effect(
    "shows none for a fenced marker in a malformed review",
    noneForHidden(fencedMessage),
    endToEndMillis,
  )
  it.effect(
    "shows a quoted marker in a malformed review (0.3.19)",
    shownForQuoted,
    endToEndMillis,
  )
})
