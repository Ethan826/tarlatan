// Owner ruling R3 (dogfood-33), the stopgap for an incomplete review's
// findings: through Program, a session review (Codex and Claude) and a
// task review whose final message holds the incomplete marker before a
// findings block with two findings write those findings, in the findings
// draft's format, to their own file:
// `<stateDir>/<sessionId>.<opId>.incomplete-findings.md`, or
// `<stateDir>/task-review.<opId>.incomplete-findings.md`. The session's
// findings draft is never written or replaced (a seeded draft stays byte
// for byte), the outcome stays `Unclassified`, the log gains the same
// event kinds as a stopped review with no findings, and the notice names
// the file. With an empty block no file is written and the notice says
// the review left no findings; with a block that does not decode no file
// is written and, by owner ruling R5, the notice says it left none.
// Counterexamples: the findings discarded; the session draft replaced; a
// file for `[]`; a new event. New behavior.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { AfterResult } from "../../src/program/after-result.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import { afterImplement, draftPathOf, sessionIdOf } from "./handoff-steps.ts"
import { review } from "../../src/program/review.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { reviewedTask } from "./task-review-fixtures.ts"
import { lastRecord } from "./task-review-main-fixtures.ts"

/** The marker line every message here gives. */
const marker = "Review incomplete: the module cache was read-only"

/** A stopped review with a block of two findings. */
const twoFindings =
  "Two problems so far.\n\n" +
  `${marker}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "No test covers it."}]\n' +
  "```\n"

/** A stopped review with an empty block. */
const emptyBlock = `I read two files.\n\n${marker}\n` + "```json\n[]\n```\n"

/** A stopped review whose block does not decode. */
const undecodable =
  `I read two files.\n\n${marker}\n` + '```json\n[{"id": 1}]\n```\n'

/** The two findings in the findings draft's format, written out. */
const expectedFile = (opId: string) =>
  "# Findings\n\n" +
  `## ${opId}:F1 (major)\n\n` +
  "File: `greeting.txt`\n\n" +
  "The greeting lacks a name.\n\n" +
  `## ${opId}:F2 (minor)\n\n` +
  "No test covers it.\n"

/** A findings draft the owner already has, which the review must keep. */
const seededDraft = "# Findings\n\nThe owner's own notes.\n"

/** `run` with the lines it adds after its result kept in `lines`. */
const keepingLines = <A, E, R>(
  run: Effect.Effect<A, E, R>,
  lines: Array<string>,
) =>
  Effect.provideService(run, AfterResult, {
    add: (line) => Effect.sync(() => lines.push(line)),
  })

/** The names in the state directory ending in `.incomplete-findings.md`. */
const incompleteFiles = (harness: Harness) =>
  Arr.filter(readdirSync(harness.dir), (name) =>
    name.endsWith(".incomplete-findings.md"),
  )

/**
 * The kinds of the events appended since `before` events: each event's
 * class, by its prototype, so two lists compare kind by kind.
 */
const tagsSince = (harness: Harness, before: number) =>
  Effect.map(eventsOf(harness), (events) =>
    Arr.map(Arr.drop(events, before), (event): unknown =>
      Object.getPrototypeOf(event),
    ),
  )

/** Asserts `kept` and `empty` hold the same kinds, in the same order. */
const sameKinds = (
  kept: ReadonlyArray<unknown>,
  empty: ReadonlyArray<unknown>,
) => {
  expect(kept).toHaveLength(empty.length)
  Arr.zip(kept, empty).forEach(([one, other]) => {
    expect(one).toBe(other)
  })
}

/**
 * A session review played by `script` after a seeded draft: its op, the
 * lines after its result, the tags it appended and the draft afterward.
 */
const stoppedSessionReview = (
  harness: Harness,
  run: (harness: Harness) => Effect.Effect<{ readonly opId: string }, unknown>,
) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const draft = yield* draftPathOf(harness)
    writeFileSync(draft, seededDraft)
    const before = (yield* eventsOf(harness)).length
    const lines: Array<string> = []
    const recorded = yield* keepingLines(run(harness), lines)
    const tags = yield* tagsSince(harness, before)
    const sessionId = yield* sessionIdOf(harness)
    return {
      recorded,
      lines,
      tags,
      path:
        `${harness.dir}/${sessionId}.${recorded.opId}` +
        ".incomplete-findings.md",
      draft: readFileSync(draft, "utf8"),
    }
  })

/** A Codex session review whose final message is `message`. */
const codexRun = (message: string) => (harness: Harness) =>
  Effect.suspend(() => {
    harness.client.enqueue(codexReview(message))
    return review(harness.context, { waive: true, attest: true })
  })

/** A Claude session review played by `script`. */
const claudeRun = (script: ClientScript) => (harness: Harness) =>
  reviewedWith(harness, claudeWhole, script)

/** The tags a Codex review stopped with an empty block appends. */
const emptyBlockTags = (harness: Harness) =>
  Effect.map(
    stoppedSessionReview(harness, codexRun(emptyBlock)),
    (stopped) => stopped.tags,
  )

/** Asserts a session review kept its two findings and nothing else changed. */
const keptBoth = (
  stopped: Effect.Success<ReturnType<typeof stoppedSessionReview>>,
) => {
  const { recorded, path } = stopped
  expect(recorded).toMatchObject({ outcome: new Unclassified() })
  expect(readFileSync(path, "utf8")).toBe(expectedFile(recorded.opId))
  expect(stopped.draft).toBe(seededDraft)
  expect(stopped.lines).toHaveLength(1)
  expect(stopped.lines[0]).toContain(
    `The findings it reported are kept in ${path}. `,
  )
}

const codexKept = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* stoppedSessionReview(harness, codexRun(twoFindings))
    keptBoth(stopped)
    expect(incompleteFiles(harness)).toHaveLength(1)
    return stopped.tags
  })

const claudeKept = (harness: Harness) =>
  Effect.gen(function* () {
    const script = claudeReview(twoFindings)
    keptBoth(yield* stoppedSessionReview(harness, claudeRun(script)))
  })

/** Asserts a stopped review wrote no file and noticed `lines` as given. */
const nothingKept = (message: string, noticed: number) => (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* stoppedSessionReview(harness, codexRun(message))
    expect(stopped.recorded).toMatchObject({ outcome: new Unclassified() })
    expect(existsSync(stopped.path)).toBe(false)
    expect(incompleteFiles(harness)).toEqual([])
    expect(stopped.draft).toBe(seededDraft)
    expect(stopped.lines).toHaveLength(noticed)
    stopped.lines.forEach((line) => {
      expect(line).toContain("The review left no findings. ")
    })
  })

const taskReviewKept = (harness: Harness) =>
  Effect.gen(function* () {
    const lines: Array<string> = []
    yield* keepingLines(reviewedTask(harness, codexReview(twoFindings)), lines)
    const recorded = yield* lastRecord(harness)
    const path =
      `${harness.dir}/task-review.${recorded.opId}` + ".incomplete-findings.md"
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.findings).toEqual(Option.none())
    expect(recorded.files.draft).toEqual(Option.none())
    expect(readFileSync(path, "utf8")).toBe(expectedFile(recorded.opId))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`The findings it reported are kept in ${path}. `)
  })

const taskReviewEmpty = (harness: Harness) =>
  Effect.gen(function* () {
    const lines: Array<string> = []
    yield* keepingLines(reviewedTask(harness, codexReview(emptyBlock)), lines)
    expect(incompleteFiles(harness)).toEqual([])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain("The review left no findings. ")
  })

describe("an incomplete review's findings file (ruling R3)", () => {
  it.effect(
    "a Codex session review keeps both findings, with no new event kind",
    () =>
      Effect.gen(function* () {
        const kept = yield* withHarness({ repository: true }, codexKept)
        const empty = yield* withHarness({ repository: true }, emptyBlockTags)
        expect(empty.length).toBeGreaterThan(0)
        sameKinds(kept, empty)
      }),
    repositoryHarnessMillis * 2,
  )
  it.effect(
    "a Claude session review keeps both findings",
    () => withHarness({ repository: true }, claudeKept),
    repositoryHarnessMillis,
  )
  it.effect(
    "an empty block writes no file and the notice says so",
    () => withHarness({ repository: true }, nothingKept(emptyBlock, 1)),
    repositoryHarnessMillis,
  )
  it.effect(
    "an undecodable block writes no file and the notice says so (R5)",
    () => withHarness({ repository: true }, nothingKept(undecodable, 1)),
    repositoryHarnessMillis,
  )
  it.effect("a task review keeps both findings in its own file", () =>
    withHarness({}, taskReviewKept),
  )
  it.effect("a task review with an empty block writes no file", () =>
    withHarness({}, taskReviewEmpty),
  )
})
