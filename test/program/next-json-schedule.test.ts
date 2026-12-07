// `next --json`'s schedule against literals (dogfood-24 owner rulings 14 and
// 17; review finding F7), under the recorded default policy: the `gateOwed`
// field and the `review` line exactly as `NextReportJson` prints them, the
// line's `command` and `verdict` as before and `scheduled` added. With the
// gate due after a passing Claude review: Codex whole, allowed, the gate
// owed. With no review owed after a passing gate: no `scheduled`, refused
// `NoReviewOwed`. With the optional re-review after the gate's only finding
// is overruled: Codex whole, allowed, no gate owed. With the gate attempt
// unusable: the gate still owed beside a refused review line, in the JSON
// and in the text. Counterexamples: the gate line hidden while the review
// is refused; a schedule shown where none is owed; a field lost.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, type NextLine } from "../../src/domain/next.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review } from "../../src/domain/session.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { type ClientScript, killedBy } from "../fixtures/clients/fake-client.ts"
import {
  afterClean,
  afterFindings,
  corrected,
  reviewed,
} from "./handoff-steps.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

const { Codex } = Clients

/** The part of the printed report these tests read. */
const Printed = Schema.Struct({
  gateOwed: Schema.Unknown,
  lines: Schema.Array(Schema.Unknown),
})

/** Whether a line of `next` is its `review` line. */
const isReviewLine = (line: NextLine) =>
  Schema.is(JudgedCommand)(line) && Schema.is(Review)(line.command)

/** `next --json`'s `gateOwed` and `review` line, and `next`'s text. */
const printedSchedule = (harness: Harness) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, harness.status)
    const printed = yield* Schema.decodeUnknownEffect(Printed)(
      yield* Schema.encodeEffect(NextReportJson)(summary),
    )
    const index = yield* Effect.fromOption(
      Arr.findFirstIndex(summary.lines, isReviewLine),
    )
    return {
      gateOwed: printed.gateOwed,
      review: printed.lines[index],
      text: renderNext(summary),
    }
  })

/** A flagless `review`, as `next --json` has printed it since dogfood-23. */
const flaglessReview = {
  _tag: "Review",
  client: { _tag: "None" },
  scope: { _tag: "None" },
  reason: { _tag: "None" },
}

/** No client owes the gate. */
const noGate = { _tag: "None" }

/** Codex owes the gate. */
const codexGate = { _tag: "Some", value: Codex }

/** The gate review, Codex on the whole tree, as `scheduled` prints it. */
const codexWhole = { client: Codex, scope: ReviewScopes.Whole }

/** The text line that names the owed gate. */
const gateText = "gate owed: codex; the review below is the gate review"

/** A Codex review whose leader is killed before any output: `Crashed`. */
const codexCrash: ClientScript = { lines: [], exit: killedBy("SIGKILL") }

/** Implement, Codex asks for changes, correct, Claude since-last passes. */
const claudePassed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness, claudeReviewClean)
  })

const gateDue = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    const shown = yield* printedSchedule(harness)
    expect([shown.gateOwed, shown.review]).toEqual([
      codexGate,
      {
        _tag: "JudgedCommand",
        command: flaglessReview,
        verdict: { _tag: "NextAllowed" },
        scheduled: codexWhole,
      },
    ])
    expect(shown.text).toContain(`${gateText}\n`)
    expect(shown.text).toContain("\nreview (codex, whole): allowed\n")
  })

const noneOwed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const shown = yield* printedSchedule(harness)
    expect([shown.gateOwed, shown.review]).toEqual([
      noGate,
      {
        _tag: "JudgedCommand",
        command: flaglessReview,
        verdict: { _tag: "NextRefused", refusals: ["NoReviewOwed"] },
      },
    ])
    expect(shown.text).not.toContain("gate owed")
    expect(shown.text).toContain("\nreview: refused (NoReviewOwed)\n")
  })

const optionalReReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* overruled(harness, "F1", "The name is optional.")
    const shown = yield* printedSchedule(harness)
    expect([shown.gateOwed, shown.review]).toEqual([
      noGate,
      {
        _tag: "JudgedCommand",
        command: flaglessReview,
        verdict: { _tag: "NextAllowed" },
        scheduled: codexWhole,
      },
    ])
    expect(shown.text).not.toContain("gate owed")
  })

const unusableGate = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    yield* reviewed(harness, codexCrash)
    const shown = yield* printedSchedule(harness)
    expect([shown.gateOwed, shown.review]).toEqual([
      codexGate,
      {
        _tag: "JudgedCommand",
        command: flaglessReview,
        verdict: { _tag: "NextRefused", refusals: ["WrongState"] },
        scheduled: codexWhole,
      },
    ])
    expect(shown.text).toContain(`${gateText}\n`)
    expect(shown.text).toContain(
      "\nreview (codex, whole): refused (WrongState)\n",
    )
  })

describe("next --json's schedule under the recorded default", () => {
  const clients = defaultSourcedPolicy
  it.effect(
    "prints the gate due as Codex whole, allowed, with the gate owed",
    () => withHarness({ repository: true, clients }, gateDue),
    repositoryHarnessMillis,
  )
  it.effect(
    "prints no schedule and NoReviewOwed after a passing gate",
    () => withHarness({ repository: true, clients }, noneOwed),
    repositoryHarnessMillis,
  )
  it.effect(
    "prints the optional re-review as Codex whole with no gate owed",
    () => withHarness({ repository: true, clients }, optionalReReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "keeps the gate line beside a refused review after an unusable gate",
    () => withHarness({ repository: true, clients }, unusableGate),
    repositoryHarnessMillis,
  )
})
