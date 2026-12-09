// Owner ruling R3 (dogfood-33), through the CLI's `main`: a Codex session
// review stopped with two findings writes them to
// `<stateDir>/<sessionId>.<opId>.incomplete-findings.md`; its stderr
// notice and a fresh `status`'s `incompleteReview` name that same path,
// and the file holds both findings. A task review so stopped names
// `<stateDir>/task-review.<opId>.incomplete-findings.md` in its notice.
// Counterexamples: `status` naming a path the launch did not write; the
// notice naming none. New behavior.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import {
  configOf,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { succeeded } from "./production-harness-run.ts"
import {
  implemented,
  orderedCli,
  review,
  taskReviewed,
} from "./review-incomplete-cli-fixtures.ts"

/** A stopped review's final message with two findings. */
const twoFindings =
  "Two problems so far.\n\n" +
  "Review incomplete: the module cache was read-only\n" +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** `status`'s printed report with only the file `incompleteReview` names. */
const PrintedFile = Schema.Struct({
  report: Schema.Struct({
    incompleteReview: Schema.Struct({
      value: Schema.Struct({
        findingsFile: Schema.Struct({ value: Schema.String }),
      }),
    }),
  }),
})

/** The incomplete-findings file a fresh `status` names. */
const statusNames = (layout: Parameters<typeof succeeded>[0]) =>
  Effect.gen(function* () {
    const run = yield* succeeded(layout, ["status"])
    const printed = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedFile),
    )(run.out.join("\n"))
    return printed.report.incompleteReview.value.findingsFile.value
  })

const sessionReviewNamed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(
        layout,
        configOf(layout, { clients: { reviewer: Clients.Codex } }),
      )
      yield* implemented(layout)
      const run = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: twoFindings,
      })
      const recorded = yield* printedAttempt(run)
      const path = recorded.handoffPath.replace(
        ".handoff.md",
        ".incomplete-findings.md",
      )
      expect(path.startsWith(`${layout.state}/`)).toBe(true)
      expect(readFileSync(path, "utf8")).toContain(`## ${recorded.opId}:F2`)
      expect(run.err.join("\n")).toContain(
        `The findings it reported are kept in ${path}. `,
      )
      expect(yield* statusNames(layout)).toBe(path)
    }),
  )

const taskReviewNamed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* taskReviewed(layout, twoFindings)
      const path =
        `${layout.state}/task-review.${recorded.opId}` +
        ".incomplete-findings.md"
      expect(readFileSync(path, "utf8")).toContain(`## ${recorded.opId}:F1`)
      expect(run.err.join("\n")).toContain(
        `The findings it reported are kept in ${path}. `,
      )
      expect(recorded.files.draft).toEqual(Option.none())
    }),
  )

describe("the incomplete-findings file named (ruling R3)", () => {
  it.effect(
    "a session review's notice and status name the file it wrote",
    sessionReviewNamed,
    endToEndMillis,
  )
  it.effect(
    "a task review's notice names the file it wrote",
    taskReviewNamed,
    endToEndMillis,
  )
})
