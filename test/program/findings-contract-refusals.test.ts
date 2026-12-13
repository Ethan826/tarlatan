// Dogfood-40a rulings 1 and 2, through Program over a real repository:
// after a first review and a second, each recording F2 (major) and F1
// (minor), with a correction between them, `correct` refuses each findings
// file that breaks the contract with `FindingsFileMalformed`, naming the
// first violation in file order and its line, before launch: an unknown
// id, `coordinator:C1`, F1 with a severity neither review gave it, the
// first review's own F2 heading (the same local id and severity as the
// second's, so only the review qualifier differs: review mxmbfwzw-mloe22
// F4), a finding section twice, two notes sections, a notes section
// between two findings (named at its heading: review mxmbfwzw-mloe22 F1,
// new behavior), another level-2 heading, text before `# Findings`, no
// finding section, an empty file, and a shape violation after a
// membership one. Each refusal appends nothing, publishes nothing and
// launches nothing.
// Counterexamples: a refusal that names no line or the wrong one; one that
// launches anyway; a parse of ids that accepts another review's `F2`; a
// heading matched by its id and severity without its review; a heading
// matched by its id alone; a duplicate, a second notes section or a notes
// section between findings accepted.
//
// New behavior: at the base every file here is taken and the correction
// launches (stub: `FindingsFileMalformed` exists and is never raised); the
// first case fails at the `toMatchObject` assertion on the error.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { writeFileSync } from "node:fs"
import type { OpId } from "../../src/domain/ids.ts"
import { correct } from "../../src/program/correct.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterImplement,
  corrected,
  findingsFileOf,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"

/** A review with two findings: F2 (major, with a file), then F1 (minor). */
const twoFindingsReview = twoFindings.codexReviewTwoFindings

/** The file of these lines, each ended by a newline. */
const file = (...lines: ReadonlyArray<string>) => `${lines.join("\n")}\n`

/** The reason for a heading that matches no finding. */
const noFinding = (heading: string) =>
  `\`${heading}\` heads no finding of the review corrected`

const notes = "## Owner's notes"
const blank = "no `# Findings` line; the file is blank"
const before = "text before `# Findings`; only blank lines may precede it"
const secondNotes = "a second `## Owner's notes` section"
const middleNotes =
  "`## Owner's notes` between two sections; the notes come first or last"
const noSection =
  "no finding section; a correction answers at least one finding"

/** One refused file: its name, its text, and the line and reason named. */
type Refused = readonly [string, string, number, string]

/** The refused files, with the first review `first` and second `second`. */
const refusedFiles = (first: OpId, second: OpId): ReadonlyArray<Refused> => {
  const f2 = `## ${second}:F2 (major)`
  const f1 = `## ${second}:F1 (minor)`
  const unknown = `## ${second}:F9 (major)`
  const severity = `## ${second}:F1 (major)`
  const earlier = `## ${first}:F2 (major)`
  const coordinator = "## coordinator:C1 (minor)"
  const twice = `\`${f2}\` is a second section for one finding`
  return [
    ["unknown id", file("# Findings", "", unknown), 3, noFinding(unknown)],
    [
      "coordinator:C1",
      file("# Findings", f2, coordinator),
      3,
      noFinding(coordinator),
    ],
    [
      "a changed severity",
      file("# Findings", f2, "", severity),
      4,
      noFinding(severity),
    ],
    ["first review's F2", file("# Findings", earlier), 2, noFinding(earlier)],
    ["a finding twice", file("# Findings", f2, "x", f2), 4, twice],
    ["two notes", file("# Findings", notes, f2, notes), 4, secondNotes],
    [
      "notes between two findings",
      file("# Findings", f2, "", notes, "Fix F2 first.", f1),
      4,
      middleNotes,
    ],
    [
      "another heading",
      file("# Findings", f2, "## Also"),
      3,
      noFinding("## Also"),
    ],
    ["text before", file("Fix R1.", "# Findings", f2), 1, before],
    ["no finding", file("# Findings", notes, "Fix it."), 1, noSection],
    ["an empty file", "", 1, blank],
    [
      "membership, then shape",
      file("# Findings", unknown, notes, notes),
      2,
      noFinding(unknown),
    ],
  ]
}

/**
 * The log appends, publications and client starts traced since the trace
 * was cleared; the settle step's ledger rows are not the command's.
 */
const appendsAndPublications = (harness: Harness) =>
  harness.trace.filter((entry) => entry.kind !== "ledger")

/**
 * Writes `text` as the owner's findings file, runs `correct` and asserts it
 * fails with `FindingsFileMalformed` at `line` for `reason`, appending,
 * publishing and launching nothing.
 */
const refusedAt = (harness: Harness, refused: Refused) =>
  Effect.gen(function* () {
    const [name, text, line, reason] = refused
    writeFileSync(findingsFileOf(harness), text)
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    harness.trace.length = 0
    const exit = yield* Effect.exit(correctNow(harness))
    const error = Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined
    expect(error, name).toMatchObject({
      _tag: "FindingsFileMalformed",
      path: findingsFileOf(harness),
      line,
      reason: `line ${String(line)}: ${reason}`,
    })
    expect(harness.client.launches, name).toHaveLength(launches)
    expect(appendsAndPublications(harness), name).toEqual([])
    expect(yield* eventsOf(harness), name).toEqual(before)
  })

/** `correct --findings <owner file> --attest`, with no client queued. */
const correctNow = (harness: Harness) =>
  correct(harness.context, {
    findingsFile: findingsFileOf(harness),
    waive: false,
    attest: true,
  })

const everyViolation = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* reviewed(harness, twoFindingsReview)
    yield* corrected(harness)
    const second = yield* reviewed(harness, twoFindingsReview)
    yield* Effect.forEach(
      refusedFiles(first.opId, second.opId),
      (refused) => refusedAt(harness, refused),
      { discard: true },
    )
  })

describe("correct refuses a findings file that breaks the contract", () => {
  it.effect(
    "with FindingsFileMalformed at the first violation's line, " +
      "appending and launching nothing",
    () => withHarness({ repository: true }, everyViolation),
    repositoryHarnessMillis,
  )
})
