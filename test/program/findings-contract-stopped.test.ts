// Dogfood-40a ruling 1 after a stopped review (dogfood-34), through
// Program over a real repository: the findings `correct` may answer are
// those the review's handoff reported, decoded at its recorded digest,
// never the editable kept file's. With the kept file itself passed, an id
// invented in it and a severity changed in it are refused with
// `FindingsFileMalformed` at their lines, appending and publishing
// nothing; the kept file as written passes and launches.
// Counterexample: the kept file trusted as its own authority.
//
// New behavior: at the base both edited files are taken (stub:
// `StoppedWithFindings` carries `findings`, which nothing reads); the
// first fails at the `toMatchObject` assertion on the error.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  codexStopped,
  correctionBriefs,
  keptPathOf,
  tracedCorrection,
  twoFindings,
} from "./stop-correction-fixtures.ts"

/** The line of `text` that is `heading`, counted from 1. */
const lineOf = (text: string, heading: string) =>
  text.split("\n").indexOf(heading) + 1

/** What the reason says of a heading that matches no finding. */
const matchesNothing = "heads no finding of the review corrected"

/** The reason for a heading that matches no finding, at `line`. */
const noFinding = (line: number, heading: string) =>
  `line ${String(line)}: \`${heading}\` ${matchesNothing}`

/**
 * The log appends, publications and client starts traced since the trace
 * was cleared; the settle step's ledger rows are not the command's.
 */
const appendsAndPublications = (harness: Harness) =>
  harness.trace.filter((entry) => entry.kind !== "ledger")

/**
 * Writes `text` to the kept file `kept`, runs `correct` from it and asserts
 * the refusal names `heading`'s line, appending and publishing nothing.
 */
const keptRefused = (
  harness: Harness,
  kept: string,
  text: string,
  heading: string,
) =>
  Effect.gen(function* () {
    writeFileSync(kept, text)
    const line = lineOf(text, heading)
    expect(line).toBeGreaterThan(1)
    const before = yield* eventsOf(harness)
    harness.trace.length = 0
    const exit = yield* Effect.exit(tracedCorrection(harness, kept, []))
    const error = Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined
    expect(error).toMatchObject({
      _tag: "FindingsFileMalformed",
      path: kept,
      line,
      reason: noFinding(line, heading),
    })
    expect(appendsAndPublications(harness)).toEqual([])
    expect(yield* eventsOf(harness)).toEqual(before)
  })

const reportedOnly = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    const written = readFileSync(kept, "utf8")
    const f2 = `## ${stopped.opId}:F2 (minor)`
    expect(written.split("\n")).toContain(f2)
    const invented = `## ${stopped.opId}:F3 (major)`
    const withInvented = `${written}\n${invented}\n\nInvented.\n`
    yield* keptRefused(harness, kept, withInvented, invented)
    const severity = `## ${stopped.opId}:F2 (major)`
    const changed = written.replace(f2, severity)
    yield* keptRefused(harness, kept, changed, severity)
    writeFileSync(kept, written)
    const launches = harness.client.launches.length
    yield* tracedCorrection(harness, kept, [])
    expect(harness.client.launches).toHaveLength(launches + 1)
    correctionBriefs(harness, stopped.opId, readFileSync(kept))
  })

describe("correct after a stopped review", () => {
  it.effect(
    "answers only the findings its handoff reported, not the kept file's",
    () => withHarness({ repository: true }, reportedOnly),
    repositoryHarnessMillis,
  )
})
