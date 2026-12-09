// Owner ruling R8 (dogfood-33), through Program: the incomplete notice and
// the incomplete-findings file follow the marker, not the outcome. A
// Claude session review that ends `MaxTurns` with the marker before two
// findings keeps its outcome, writes the findings, in the findings draft's
// format, to `<stateDir>/<sessionId>.<opId>.incomplete-findings.md`, and
// adds one line naming it. A run with no final message gets neither: a
// Codex review killed before writing one (`Crashed`) and a Claude review
// whose max-turns result carries no message add no line and write no
// file. The CLI cases (a crash and a usage limit) are in
// review-incomplete-outcome-cli.test.ts. Counterexamples: the notice
// withheld because max turns decided the outcome; a notice or a file for
// a run with no final message. New behavior: before R8 the `MaxTurns`
// case prints nothing and writes nothing.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { readdirSync, readFileSync } from "node:fs"
import { Crashed, MaxTurns } from "../../src/domain/outcomes.ts"
import { AfterResult } from "../../src/program/after-result.ts"
import { review } from "../../src/program/review.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import { type ClientScript, killedBy } from "../fixtures/clients/fake-client.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import { afterImplement, sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** A stopped review with a block of two findings. */
const twoFindings =
  "Two problems so far.\n\n" +
  "Review incomplete: the module cache was read-only\n" +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "No test covers it."}]\n' +
  "```\n"

/** The two findings in the findings draft's format, written out. */
const expectedFile = (opId: string) =>
  "# Findings\n\n" +
  `## ${opId}:F1 (major)\n\n` +
  "File: `greeting.txt`\n\n" +
  "The greeting lacks a name.\n\n" +
  `## ${opId}:F2 (minor)\n\n` +
  "No test covers it.\n"

/** A `success` result's subtype and error flag, as the fixture writes them. */
const successResult = '"subtype":"success","is_error":false'

/** Claude's max-turns result's subtype and error flag. */
const maxTurnsResult = '"subtype":"error_max_turns","is_error":true'

/** `line` with a `success` result turned into Claude's max turns. */
const maxTurnsLine = (line: string) =>
  line.replace(successResult, maxTurnsResult)

/** `line` with its result's empty message dropped. */
const withoutMessage = (line: string) => line.replace('"result":"",', "")

/** `script` with its `success` result turned into Claude's max turns. */
const atMaxTurns = (script: ClientScript): ClientScript => ({
  ...script,
  lines: Arr.map(script.lines, maxTurnsLine),
})

/** A Claude review's lines whose result carries no message. */
const noMessageLines = Arr.map(claudeReview("").lines, withoutMessage)

/** A Claude review at max turns whose result carries no message. */
const maxTurnsNoMessage = atMaxTurns({
  ...claudeReview(""),
  lines: noMessageLines,
})

/** A Codex review killed before writing its final message. */
const crashedNoMessage: ClientScript = {
  lines: codexCompletedLines,
  exit: killedBy("SIGKILL"),
}

/** The incomplete-findings file of the session review `opId`. */
const findingsFile = (harness: Harness, sessionId: string, opId: string) =>
  `${harness.dir}/${sessionId}.${opId}.incomplete-findings.md`

/** The names in the state directory ending in `.incomplete-findings.md`. */
const incompleteFiles = (harness: Harness) =>
  Arr.filter(readdirSync(harness.dir), (name) =>
    name.endsWith(".incomplete-findings.md"),
  )

/** A Codex session review played by `script`. */
const codexRun = (harness: Harness, script: ClientScript) =>
  Effect.suspend(() => {
    harness.client.enqueue(script)
    return review(harness.context, { waive: true, attest: true })
  })

/** `run` after an implement, with the lines it adds after its result. */
const withLines = <A, E, R>(harness: Harness, run: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const lines: Array<string> = []
    const recorded = yield* Effect.provideService(run, AfterResult, {
      add: (line) => Effect.sync(() => lines.push(line)),
    })
    return { recorded, lines }
  })

const claudeMaxTurnsKept = (harness: Harness) =>
  Effect.gen(function* () {
    const script = atMaxTurns(claudeReview(twoFindings))
    expect(script.lines.join("\n")).toContain(maxTurnsResult)
    const { recorded, lines } = yield* withLines(
      harness,
      reviewedWith(harness, claudeWhole, script),
    )
    expect(recorded).toMatchObject({ outcome: new MaxTurns() })
    const sessionId = yield* sessionIdOf(harness)
    const path = findingsFile(harness, sessionId, recorded.opId)
    expect(readFileSync(path, "utf8")).toBe(expectedFile(recorded.opId))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`The findings it reported are kept in ${path}. `)
  })

const codexCrashedNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const { recorded, lines } = yield* withLines(
      harness,
      codexRun(harness, crashedNoMessage),
    )
    const crashed = new Crashed({ signal: "SIGKILL" })
    expect(recorded).toMatchObject({ outcome: crashed })
    expect(lines).toEqual([])
    expect(incompleteFiles(harness)).toEqual([])
  })

const claudeMaxTurnsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    expect(maxTurnsNoMessage.lines.join("\n")).not.toContain('"result":')
    const { recorded, lines } = yield* withLines(
      harness,
      reviewedWith(harness, claudeWhole, maxTurnsNoMessage),
    )
    expect(recorded).toMatchObject({ outcome: new MaxTurns() })
    expect(lines).toEqual([])
    expect(incompleteFiles(harness)).toEqual([])
  })

describe("the incomplete notice follows the marker (R8)", () => {
  it.effect(
    "a Claude review at max turns keeps its findings and is noticed",
    () => withHarness({ repository: true }, claudeMaxTurnsKept),
    repositoryHarnessMillis,
  )
  it.effect(
    "a crashed Codex review with no final message gets neither",
    () => withHarness({ repository: true }, codexCrashedNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "a Claude review at max turns with no message gets neither",
    () => withHarness({ repository: true }, claudeMaxTurnsNothing),
    repositoryHarnessMillis,
  )
})
