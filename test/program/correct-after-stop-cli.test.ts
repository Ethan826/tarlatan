// Dogfood-34 rulings 1, 5, 6, 8 and 9, through the CLI's `main` with the
// fake clients (the design's provoked stop; no live client): a Codex
// session review recorded `Unclassified`, `Crashed` or `RateLimited`, and
// a Claude one recorded `MaxTurns` or `Unclassified`, each with the marker
// and two findings, admits `tl correct --findings <kept file> --waive
// --attest`. Batch I is the usual one, its `ReviewChecked` and
// `HandoffApproved` naming the stopped review's op and the approval the
// kept file's SHA-256. The launch's stderr line and `status`'s recovery
// name that command, then the back-up; the brief the corrector received
// holds the reviewer's reason, its first 300 characters. Counterexamples:
// admission keyed on the outcome or on the kept file alone; batch I naming
// another review; the whole reason in the brief.
//
// New behavior: at the base (v0.3.3) each `correct` exits 1 with
// `WrongState`, and the stderr line and `status` give the back-up alone.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { HandoffApproved, ReviewChecked } from "../../src/domain/events.ts"
import {
  Crashed,
  MaxTurns,
  RateLimited,
  type StepOutcome,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import { Sha256 } from "../../src/domain/session.ts"
import * as notice from "../../src/format/incomplete-notice.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import {
  endToEndMillis,
  fakeClaude,
  fakeCodex,
  printed,
  script,
} from "./production-harness-clients.ts"
import { loggedEvents, recorded } from "./production-harness-ledger.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { succeeded } from "./production-harness-run.ts"
import {
  claudeReviewing,
  crashingCodex,
  implemented,
  limitedCodex,
  longReason,
  noticedAfterResult,
  orderedCli,
  overlongReason,
  review,
  shownReason,
} from "./review-incomplete-cli-fixtures.ts"
import { claudeAtMaxTurns } from "./stop-correction-fixtures.ts"

/** A stopped review's final message with two findings. */
const twoFindings =
  `Two problems so far.\n\nReview incomplete: ${longReason}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** The fake `claude` at max turns, its final message `text`. */
const claudeMaxTurns = (text: string) =>
  fakeClaude.replace(
    printed(claudeSuccess.lines),
    printed(claudeAtMaxTurns(text).lines),
  )

/**
 * How one case stops its review: the reviewer, whose fake executable is
 * named for it, the fake's program and the outcome.
 */
interface StopCase {
  readonly reviewer: Client
  readonly program: string
  readonly outcome: StepOutcome
}

const cases: ReadonlyArray<readonly [string, StopCase]> = [
  [
    "a Codex review recorded Unclassified",
    {
      reviewer: Clients.Codex,
      program: fakeCodex,
      outcome: new Unclassified(),
    },
  ],
  [
    "a Codex review recorded Crashed",
    {
      reviewer: Clients.Codex,
      program: crashingCodex,
      outcome: new Crashed({ signal: "SIGKILL" }),
    },
  ],
  [
    "a Codex review recorded RateLimited",
    {
      reviewer: Clients.Codex,
      program: limitedCodex,
      outcome: new RateLimited({ windows: [] }),
    },
  ],
  [
    "a Claude review recorded MaxTurns",
    {
      reviewer: Clients.Claude,
      program: claudeMaxTurns(twoFindings),
      outcome: new MaxTurns(),
    },
  ],
  [
    "a Claude review recorded Unclassified",
    {
      reviewer: Clients.Claude,
      program: claudeReviewing(twoFindings),
      outcome: new Unclassified(),
    },
  ],
]

/** The tags of the usual correction batch I. */
const batchITags = [
  "ReviewChecked",
  "HandoffApproved",
  "Intended",
  "LauncherRecorded",
  "BriefRecorded",
  "SnapshotKept",
]

/** `status`'s printed report with only `incompleteReview` kept. */
const PrintedRecovery = Schema.Struct({
  report: Schema.Struct({
    incompleteReview: Schema.Struct({
      value: Schema.Struct({ recovery: Schema.String }),
    }),
  }),
})

/** The recovery a fresh `status` shows. */
const statusRecovery = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* succeeded(layout, ["status"])
    const shown = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedRecovery),
    )(run.out.join("\n"))
    return shown.report.incompleteReview.value.recovery
  })

/** Asserts batch I after the review `opId`, from the kept file `kept`. */
const batchIFrom = (layout: Layout, opId: string, kept: string) =>
  Effect.gen(function* () {
    const events = yield* loggedEvents(layout)
    const at = Arr.findLastIndex(events, Schema.is(ReviewChecked))
    const batch = Option.match(at, {
      onNone: () => [],
      onSome: (index) => events.slice(index, index + batchITags.length),
    })
    expect(batch).toMatchObject(Arr.map(batchITags, (tag) => ({ _tag: tag })))
    const [checked, approved] = batch
    expect(checked).toMatchObject({ reviewOpId: opId })
    expect(Schema.is(HandoffApproved)(approved)).toBe(true)
    expect(approved).toMatchObject({
      fromOpId: opId,
      findingsSha256: Option.some(Sha256.make(sha256Of(readFileSync(kept)))),
    })
  })

/** One case: the review stops, the notice and status, then `correct`. */
const admitted = (stop: StopCase) =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, { clients: { reviewer: stop.reviewer } }),
      )
      const implementOp = yield* implemented(layout)
      script(`${layout.bin}/${stop.reviewer}`, stop.program)
      const run = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: twoFindings,
      })
      const stopped = yield* printedAttempt(run)
      expect(stopped.outcome).toEqual(stop.outcome)
      const kept = stopped.handoffPath.replace(
        ".handoff.md",
        ".incomplete-findings.md",
      )
      const target = new BackUpToAttempt({ opId: implementOp })
      const recovery = notice.sessionReviewRecoveryFrom(
        target,
        Option.some(kept),
      )
      noticedAfterResult(run, [
        `tl correct --findings ${kept} --waive --attest; or tl back-up`,
        recovery,
      ])
      expect(yield* statusRecovery(layout)).toBe(recovery)
      script(`${layout.bin}/${Clients.Claude}`, fakeClaude)
      const words = ["correct", "--findings", kept, "--waive", "--attest"]
      yield* succeeded(layout, words)
      yield* batchIFrom(layout, stopped.opId, kept)
      const brief = recorded(layout, "claude-argv") ?? ""
      expect(brief).toContain(
        "The review stopped before it finished verifying.",
      )
      expect(brief).toContain(shownReason)
      expect(brief).not.toContain(overlongReason)
    }),
  )

describe("correct after a stopped review, through the CLI (dogfood-34)", () => {
  it.effect.each(cases)(
    "is admitted after %s",
    ([, stop]) => admitted(stop),
    endToEndMillis,
  )
})
