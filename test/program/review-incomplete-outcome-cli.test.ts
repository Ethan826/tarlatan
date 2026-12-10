// Owner ruling R8 (dogfood-33), through the CLI's `main`: the incomplete
// notice and the incomplete-findings file follow the marker, not the
// outcome. A Codex session review that crashes (SIGKILL) and a task
// review cut off by the usage limit, each after writing a final message
// with the marker on its own line, keep their recorded outcome (`Crashed`,
// `RateLimited`) and still print the notice once, after the result: with
// an empty block it says the review left no findings and writes no file;
// with two findings it writes them to the review's file and names it.
// `status` shows the crashed session review's incomplete review with that
// file and, since dogfood-34 (ruling 9), a recovery that names the
// correction from that file before the back-up. These replace
// dogfood-32's "for a marker in a crashed run" and "for a marker in a run
// cut off by the usage limit", which expected no
// notice (moved from review-incomplete-cli-unnoticed.test.ts).
// Counterexamples: the notice or the file withheld because a signal or a
// usage limit decided the outcome; the outcome changed to `Unclassified`.
//
// New behavior: before R8 each case prints no notice and writes no file.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Formatter, Option, Schema } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { IncompleteReviewReport } from "../../src/domain/incomplete-review.ts"
import { Crashed, RateLimited } from "../../src/domain/outcomes.ts"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import * as notice from "../../src/format/incomplete-notice.ts"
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
  crashingCodex,
  implemented,
  limitedCodex,
  longReason,
  noticedAfterResult,
  orderedCli,
  review,
  shownReason,
  stoppedMessage,
  taskReviewed,
} from "./review-incomplete-cli-fixtures.ts"

/** A stopped review's final message with two findings. */
const twoFindings =
  `Two problems so far.\n\nReview incomplete: ${longReason}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** The notice's words for a review that left no findings. */
const leftNone = "The review left no findings."

/** The notice's words naming the file at `path`. */
const keptIn = (path: string) => `The findings it reported are kept in ${path}.`

/** The incomplete-findings file beside a session review's handoff. */
const sessionFile = (handoffPath: string) =>
  handoffPath.replace(".handoff.md", ".incomplete-findings.md")

/** The incomplete-findings file of the task review `opId`. */
const taskFile = (layout: Layout, opId: string) =>
  `${layout.state}/task-review.${opId}.incomplete-findings.md`

/** A Codex session review that crashes after writing `message`. */
const crashedReview = (layout: Layout, message: string) =>
  Effect.gen(function* () {
    writeConfig(
      layout,
      configOf(layout, { clients: { reviewer: Clients.Codex } }),
    )
    const implementOp = yield* implemented(layout)
    script(`${layout.bin}/codex`, crashingCodex)
    const run = yield* orderedCli(layout, review, { FAKE_MESSAGE: message })
    const recorded = yield* printedAttempt(run)
    expect(recorded.outcome).toEqual(new Crashed({ signal: "SIGKILL" }))
    return { run, recorded, implementOp }
  })

/** A task review cut off by the usage limit after writing `message`. */
const limitedTaskReview = (layout: Layout, message: string) =>
  Effect.gen(function* () {
    script(`${layout.bin}/codex`, limitedCodex)
    const reviewed = yield* taskReviewed(layout, message)
    expect(reviewed.recorded.outcome).toEqual(new RateLimited({ windows: [] }))
    return reviewed
  })

/** The task review's recovery, as the notice gives it. */
const taskRecovery = ["tl task review ", "--include <file>"]

/** `status`'s printed report with only `incompleteReview` kept. */
const PrintedIncomplete = Schema.Struct({
  report: Schema.Struct({ incompleteReview: Schema.Unknown }),
})

/** The `incompleteReview` a fresh `status` printed. */
const shownIncomplete = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* succeeded(layout, ["status"])
    const printed = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedIncomplete),
    )(run.out.join("\n"))
    return printed.report.incompleteReview
  })

/** Encodes a report as `status` does. */
const encodedReport = Schema.encodeEffect(Schema.Option(IncompleteReviewReport))

/** `encoded` as `status` prints it, parsed. */
const parsed = (encoded: unknown): unknown =>
  JSON.parse(Formatter.formatJson(encoded, { space: 2 }))

/** `report` as `status` prints it, parsed. */
const printedReport = (report: IncompleteReviewReport) =>
  Effect.map(encodedReport(Option.some(report)), parsed)

const crashedLeftNone = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded, implementOp } = yield* crashedReview(
        layout,
        stoppedMessage,
      )
      expect(existsSync(sessionFile(recorded.handoffPath))).toBe(false)
      noticedAfterResult(run, [
        recorded.opId,
        `tl back-up ${implementOp} --note <reason> --attest`,
        leftNone,
      ])
    }),
  )

const crashedKept = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded, implementOp } = yield* crashedReview(
        layout,
        twoFindings,
      )
      const path = sessionFile(recorded.handoffPath)
      const kept = readFileSync(path, "utf8")
      expect(kept).toContain(`## ${recorded.opId}:F1`)
      expect(kept).toContain(`## ${recorded.opId}:F2`)
      noticedAfterResult(run, [recorded.opId, keptIn(path)])
      const expected = yield* printedReport({
        opId: recorded.opId,
        reason: shownReason,
        recovery: notice.sessionReviewRecoveryFrom(
          new BackUpToAttempt({ opId: implementOp }),
          Option.some(path),
        ),
        findingsFile: Option.some(path),
      })
      expect(yield* shownIncomplete(layout)).toEqual(expected)
    }),
  )

const limitedLeftNone = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* limitedTaskReview(layout, stoppedMessage)
      expect(existsSync(taskFile(layout, recorded.opId))).toBe(false)
      noticedAfterResult(run, [recorded.opId, leftNone, ...taskRecovery])
    }),
  )

const limitedKept = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* limitedTaskReview(layout, twoFindings)
      const path = taskFile(layout, recorded.opId)
      const kept = readFileSync(path, "utf8")
      expect(kept).toContain(`## ${recorded.opId}:F1`)
      expect(kept).toContain(`## ${recorded.opId}:F2`)
      noticedAfterResult(run, [recorded.opId, keptIn(path), ...taskRecovery])
    }),
  )

describe("the notice follows the marker, not the outcome (R8)", () => {
  it.effect(
    "a crashed session review with an empty block left no findings",
    crashedLeftNone,
    endToEndMillis,
  )
  it.effect(
    "a crashed session review keeps its two findings, and status names them",
    crashedKept,
    endToEndMillis,
  )
  it.effect(
    "a task review cut off by the usage limit left no findings",
    limitedLeftNone,
    endToEndMillis,
  )
  it.effect(
    "a task review cut off by the usage limit keeps its two findings",
    limitedKept,
    endToEndMillis,
  )
})
