// Test helper for dogfood-34's Program tests: stopped reviews played by
// the fake clients (a Claude review at max turns, a Codex review that ends
// cleanly with the marker, which records `Unclassified`, and a Codex review
// killed after writing its message), the kept file's path, a correction
// whose state-file reads are traced, and reads of the log.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { type Correct, Sha256 } from "../../src/domain/session.ts"
import {
  BriefRecorded,
  HandoffApproved,
  ReportRecorded,
  ReviewChecked,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { correct } from "../../src/program/correct.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { type ClientScript, killedBy } from "../fixtures/clients/fake-client.ts"
import { claudeWhole, lastBatchI, reviewedWith } from "./gate-steps.ts"
import {
  afterImplement,
  correctorEdit,
  eventsWhere,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { logBatch } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The reason every stopped review here gives. */
export const stopReason = "the module cache was read-only"

/** A final message whose marker precedes a findings block `block`. */
export const markedWith = (block: string) =>
  `Two problems so far.\n\nReview incomplete: ${stopReason}\n${block}`

/** A findings block with two findings. */
export const twoFindingsBlock =
  "```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "No test covers it."}]\n' +
  "```\n"

/** A stopped review's message with two findings. */
export const twoFindings = markedWith(twoFindingsBlock)

/** `script` with its `success` result turned into Claude's max turns. */
const atMaxTurns = (script: ClientScript): ClientScript => ({
  ...script,
  lines: Arr.map(script.lines, (line) =>
    line.replace(
      '"subtype":"success","is_error":false',
      '"subtype":"error_max_turns","is_error":true',
    ),
  ),
})

/** A Claude review at max turns whose final message is `message`. */
export const claudeAtMaxTurns = (message: string) =>
  atMaxTurns(claudeReview(message))

/** A Codex review killed by SIGKILL after writing `message`. */
export const codexCrashed = (message: string): ClientScript => ({
  ...codexReview(message),
  exit: killedBy("SIGKILL"),
})

/** Implements, then runs a Claude review played by `script`. */
export const claudeStopped = (harness: Harness, script: ClientScript) =>
  Effect.andThen(
    afterImplement(harness),
    reviewedWith(harness, claudeWhole, script),
  )

/** Implements, then runs a Codex review played by `script`. */
export const codexStopped = (harness: Harness, script: ClientScript) =>
  Effect.andThen(afterImplement(harness), reviewed(harness, script))

/** The kept file of review `opId`, beside the state directory's handoffs. */
export const keptPathOf = (harness: Harness, opId: OpId) =>
  Effect.map(
    sessionIdOf(harness),
    (sessionId) => `${harness.dir}/${sessionId}.${opId}.incomplete-findings.md`,
  )

/** The handoff path review `opId`'s `ReportRecorded` names. */
export const handoffPathOf = (harness: Harness, opId: OpId) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(ReportRecorded)), (reports) =>
    Effect.map(
      Effect.fromOption(
        Arr.findLast(reports, (report) => report.opId === opId),
      ),
      (report) => report.handoffPath,
    ),
  )

/**
 * Runs `correct --findings <file> --waive --attest`, the corrector played
 * by `correctorEdit`, with every path read through the state files kept in
 * `reads` as `read <path>` or `readIfPresent <path>` (F1 of review
 * mxgu14uj-is0agc: a trace of one read alone misses the other; F2 of
 * review mxgw1knp-etwsmu: a trace without the method cannot tell the
 * fact's read from the integrity read), and `command` as the flags give
 * it.
 */
export const tracedCorrection = (
  harness: Harness,
  file: string,
  reads: Array<string>,
  command?: Correct,
) =>
  Effect.suspend(() => {
    const { capabilities } = harness.context
    const { stateFiles } = capabilities
    harness.client.enqueue(correctorEdit)
    return correct(
      {
        ...harness.context,
        capabilities: {
          ...capabilities,
          stateFiles: {
            ...stateFiles,
            read: (path) => {
              reads.push(`read ${path}`)
              return stateFiles.read(path)
            },
            readIfPresent: (path) => {
              reads.push(`readIfPresent ${path}`)
              return stateFiles.readIfPresent(path)
            },
          },
        },
      },
      {
        findingsFile: file,
        waive: true,
        attest: true,
        ...(command === undefined ? {} : { command }),
      },
    )
  })

/** The usual correction batch I, with no departure and no armed waiver. */
export const correctionBatchI = logBatch(
  "ReviewChecked",
  "HandoffApproved",
  "Intended",
  "LauncherRecorded",
  "BriefRecorded",
  "SnapshotKept",
)

/**
 * Asserts the last batch I is the usual correction batch, its
 * `ReviewChecked` and `HandoffApproved` naming review `opId` and the
 * approval the SHA-256 of `bytes`; returns the correction's op.
 */
export const correctionBriefs = (
  harness: Harness,
  opId: OpId,
  bytes: Uint8Array,
) => {
  const batch = lastBatchI(harness)
  expect(batch).toMatchObject(correctionBatchI)
  const items = batch?.items ?? []
  const checked = Arr.filter(items, Schema.is(ReviewChecked))
  const approvedTo = Arr.filter(items, Schema.is(HandoffApproved))
  expect(Arr.map(checked, (event) => event.reviewOpId)).toEqual([opId])
  expect(Arr.map(approvedTo, (event) => event.fromOpId)).toEqual([opId])
  expect(Arr.map(approvedTo, (event) => event.findingsSha256)).toEqual([
    Option.some(Sha256.make(sha256Of(bytes))),
  ])
  return Arr.map(Arr.filter(items, Schema.is(BriefRecorded)), (brief) =>
    readFileSync(brief.briefPath, "utf8"),
  )
}
