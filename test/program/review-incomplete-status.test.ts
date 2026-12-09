// Dogfood-32 ruling 4, `status`: each in a fresh invocation of the CLI,
// reading the log and the recorded handoff, the report's
// `incompleteReview` shows the open session's latest review, the reason's
// first 300 characters and the recovery, when that review was recorded
// `Unclassified` because of the marker. It shows none once a later review
// stands on the line, with no session open, and when the handoff is
// missing or its bytes no longer match the recorded digest. No event
// records the notice. Counterexample: `status` showing a superseded or
// tampered reason.
//
// New behavior, no base stub: at the base the report has no
// `incompleteReview`, so each case fails at `shownIncomplete`'s key check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Formatter, Option, Schema } from "effect"
import { readFileSync, rmSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { IncompleteReviewReport } from "../../src/domain/incomplete-review.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import { sessionReviewRecovery } from "../../src/format/incomplete-notice.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { succeeded } from "./production-harness-run.ts"
import {
  implemented,
  orderedCli,
  review,
  shownReason,
  stoppedMessage,
} from "./review-incomplete-cli-fixtures.ts"

/** `status`'s printed report with every key kept. */
const PrintedKeys = Schema.Struct({
  report: Schema.Record(Schema.String, Schema.Unknown),
})

/** `status`'s printed report with only `incompleteReview` kept. */
const PrintedIncomplete = Schema.Struct({
  report: Schema.Struct({ incompleteReview: Schema.Unknown }),
})

/**
 * The `incompleteReview` member a fresh `status` printed; fails when the
 * report has no such member, so an omitted member does not pass for none.
 */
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

/** `report` as `status` prints it, parsed. */
const printedReport = (report: Option.Option<IncompleteReviewReport>) =>
  Effect.map(
    Schema.encodeEffect(Schema.Option(IncompleteReviewReport))(report),
    (encoded): unknown =>
      JSON.parse(Formatter.formatJson(encoded, { space: 2 })),
  )

/** What `status` prints for none. */
const printedNone = printedReport(Option.none())

/**
 * Implements, runs a Codex review that stops, and returns the review's
 * report as `status` should show it, with its handoff's path.
 */
const stoppedReview = (layout: Layout) =>
  Effect.gen(function* () {
    writeConfig(
      layout,
      configOf(layout, { clients: { reviewer: Clients.Codex } }),
    )
    const implementOp: OpId = yield* implemented(layout)
    const run = yield* orderedCli(layout, review, {
      FAKE_MESSAGE: stoppedMessage,
    })
    const recorded = yield* printedAttempt(run)
    const expected = yield* printedReport(
      Option.some({
        opId: recorded.opId,
        reason: shownReason,
        recovery: sessionReviewRecovery(
          new BackUpToAttempt({ opId: implementOp }),
        ),
        findingsFile: Option.none(),
      }),
    )
    return { implementOp, expected, handoffPath: recorded.handoffPath }
  })

const shownForLatest = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const stopped = yield* stoppedReview(layout)
      expect(yield* shownIncomplete(layout)).toEqual(stopped.expected)
      expect(yield* shownIncomplete(layout)).toEqual(stopped.expected)
    }),
  )

const noneAfterLaterReview = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const stopped = yield* stoppedReview(layout)
      yield* succeeded(layout, [
        "back-up",
        stopped.implementOp,
        "--note",
        "Run the checks first.",
        "--attest",
      ])
      expect(yield* shownIncomplete(layout)).toEqual(yield* printedNone)
      yield* succeeded(layout, review, withHome(layout))
      expect(yield* shownIncomplete(layout)).toEqual(yield* printedNone)
    }),
  )

const noneWithoutSession = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* stoppedReview(layout)
      yield* succeeded(layout, ["session", "close", "--abandoned"])
      expect(yield* shownIncomplete(layout)).toEqual(yield* printedNone)
    }),
  )

const noneForChangedHandoff = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const stopped = yield* stoppedReview(layout)
      const recorded = readFileSync(stopped.handoffPath, "utf8")
      writeFileSync(stopped.handoffPath, `${recorded}\nEdited after.\n`)
      expect(yield* shownIncomplete(layout)).toEqual(yield* printedNone)
    }),
  )

const noneForMissingHandoff = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const stopped = yield* stoppedReview(layout)
      rmSync(stopped.handoffPath, { recursive: false, force: false })
      expect(yield* shownIncomplete(layout)).toEqual(yield* printedNone)
    }),
  )

describe("status shows an incomplete review (dogfood-32 ruling 4)", () => {
  it.effect(
    "for the latest review, with the reason and the recovery",
    shownForLatest,
    endToEndMillis,
  )
  it.effect(
    "not after a back-up or a later review",
    noneAfterLaterReview,
    endToEndMillis,
  )
  it.effect("not with no session open", noneWithoutSession, endToEndMillis)
  it.effect(
    "not when the handoff's digest differs",
    noneForChangedHandoff,
    endToEndMillis,
  )
  it.effect(
    "not when the handoff is missing",
    noneForMissingHandoff,
    endToEndMillis,
  )
})
