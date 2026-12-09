// Owner ruling R5 (dogfood-33), part 1, through the CLI's `main`: every
// review recorded `Unclassified` whose final message holds the marker on
// its own line, outside fences and quotes, keeps its findings and prints
// the incomplete notice, whatever else made it `Unclassified`. A Codex
// session review and a task review whose stream has a malformed line and
// whose block holds two findings write the incomplete-findings file and
// name it in the notice; a marked review whose block does not decode, or
// is missing, prints the notice saying it left no findings and writes no
// file. The outcome stays `Unclassified`. Counterexamples: the notice
// suppressed by the malformed line (dogfood-32's rule before R5); the file
// unwritten for a malformed stream; no notice for an undecodable block.
//
// New behavior: before R5 each case prints no notice and writes no file.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import {
  endToEndMillis,
  fakeCodex,
  script,
} from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import {
  implemented,
  malformedCodex,
  noticedAfterResult,
  orderedCli,
  type OrderedRun,
  review,
  stoppedMessage,
  taskReviewed,
} from "./review-incomplete-cli-fixtures.ts"

/** The reason every message here gives. */
const reason = "the module cache was read-only"

/** The marker line. */
const marker = `Review incomplete: ${reason}`

/** A stopped review's final message with two findings. */
const twoFindings =
  `Two problems so far.\n\n${marker}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "One."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "Two."}]\n' +
  "```\n"

/** A stopped review's final message whose block is not JSON. */
const undecodableBlock =
  `Stopped early.\n\n${marker}\n` + "```json\n[{not json\n```\n"

/** A stopped review's final message with no findings block. */
const missingBlock = `Stopped early.\n\n${marker}\n`

/** The notice's words naming the file at `path`. */
const keptIn = (path: string) => `The findings it reported are kept in ${path}.`

/** The notice's words for a review that left no findings. */
const leftNone = "The review left no findings."

/**
 * Asserts that exactly one stderr line is the notice for `review`, after
 * the result, holding the reason and `words`.
 */
const noticed = (run: OrderedRun, review: string, words: string) => {
  const notices = run.err.filter((line) =>
    line.startsWith(`The reviewer marked ${review} incomplete: ${reason}.`),
  )
  expect(notices).toHaveLength(1)
  const [notice = ""] = notices
  expect(notice).toContain(words)
  expect(run.order.at(-1)).toBe(`err ${notice}`)
}

/** The incomplete-findings file beside a session review's handoff. */
const sessionFile = (handoffPath: string) =>
  handoffPath.replace(".handoff.md", ".incomplete-findings.md")

/** The incomplete-findings file of the task review `opId`. */
const taskFile = (layout: Layout, opId: string) =>
  `${layout.state}/task-review.${opId}.incomplete-findings.md`

/** A Codex session review by `codex` with `message`, and its record. */
const sessionReviewWith = (layout: Layout, codex: string, message: string) =>
  Effect.gen(function* () {
    writeConfig(
      layout,
      configOf(layout, { clients: { reviewer: Clients.Codex } }),
    )
    yield* implemented(layout)
    script(`${layout.bin}/codex`, codex)
    const run = yield* orderedCli(layout, review, { FAKE_MESSAGE: message })
    return { run, recorded: yield* printedAttempt(run) }
  })

/** A task review by `codex` with `message`, and its record. */
const taskReviewWith = (layout: Layout, codex: string, message: string) =>
  Effect.andThen(
    Effect.sync(() => {
      script(`${layout.bin}/codex`, codex)
    }),
    taskReviewed(layout, message),
  )

const sessionMalformedKept = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* sessionReviewWith(
        layout,
        malformedCodex,
        twoFindings,
      )
      expect(recorded.outcome).toEqual(new Unclassified())
      const path = sessionFile(recorded.handoffPath)
      const kept = readFileSync(path, "utf8")
      expect(kept).toContain(`## ${recorded.opId}:F1`)
      expect(kept).toContain(`## ${recorded.opId}:F2`)
      noticed(run, `review ${recorded.opId}`, keptIn(path))
    }),
  )

const taskMalformedKept = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* taskReviewWith(
        layout,
        malformedCodex,
        twoFindings,
      )
      expect(recorded.outcome).toEqual(new Unclassified())
      const path = taskFile(layout, recorded.opId)
      const kept = readFileSync(path, "utf8")
      expect(kept).toContain(`## ${recorded.opId}:F1`)
      expect(kept).toContain(`## ${recorded.opId}:F2`)
      noticed(run, `task review ${recorded.opId}`, keptIn(path))
    }),
  )

/**
 * Dogfood-32's "for a marker in a malformed stream, which decides the
 * outcome first", moved here from review-incomplete-cli-unnoticed.test.ts
 * with R5's assertion in place of `unnoticed`: the same default-config
 * review with an empty block now prints the notice once, after the result.
 */
const stoppedInMalformed = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* implemented(layout)
      script(`${layout.bin}/codex`, malformedCodex)
      const run = yield* orderedCli(layout, review, {
        FAKE_MESSAGE: stoppedMessage,
      })
      const recorded = yield* printedAttempt(run)
      expect(recorded.outcome).toEqual(new Unclassified())
      noticedAfterResult(run, [recorded.opId, leftNone])
    }),
  )

const sessionLeftNone = (message: string) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* sessionReviewWith(
        layout,
        fakeCodex,
        message,
      )
      expect(recorded.outcome).toEqual(new Unclassified())
      expect(existsSync(sessionFile(recorded.handoffPath))).toBe(false)
      noticed(run, `review ${recorded.opId}`, leftNone)
    }),
  )

const taskLeftNone = (message: string) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const { run, recorded } = yield* taskReviewed(layout, message)
      expect(recorded.outcome).toEqual(new Unclassified())
      expect(existsSync(taskFile(layout, recorded.opId))).toBe(false)
      noticed(run, `task review ${recorded.opId}`, leftNone)
    }),
  )

describe("a marked review noticed whatever made it Unclassified (R5)", () => {
  it.effect(
    "a session review with a malformed line keeps its two findings",
    sessionMalformedKept,
    endToEndMillis,
  )
  it.effect(
    "a task review with a malformed line keeps its two findings",
    taskMalformedKept,
    endToEndMillis,
  )
  it.effect(
    "a marker in a malformed stream with an empty block left no findings",
    stoppedInMalformed,
    endToEndMillis,
  )
  it.effect(
    "a session review whose block does not decode left no findings",
    sessionLeftNone(undecodableBlock),
    endToEndMillis,
  )
  it.effect(
    "a session review with no block left no findings",
    sessionLeftNone(missingBlock),
    endToEndMillis,
  )
  it.effect(
    "a task review whose block does not decode left no findings",
    taskLeftNone(undecodableBlock),
    endToEndMillis,
  )
  it.effect(
    "a task review with no block left no findings",
    taskLeftNone(missingBlock),
    endToEndMillis,
  )
})
