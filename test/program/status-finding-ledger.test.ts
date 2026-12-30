// `status` and `next` say what became of every finding of the open session
// (dogfood-54; new behavior), over a made-up log and state directory:
// after a correction that answers F1 and leaves out F2, `next` reads
// "answered, not reviewed" and "open" (fact 1); after the next review its
// text counts F1 but no longer lists it, while `status` and `next --json`
// still list it with the correction and the review (2), and F2, which no
// copy answered, is still listed though a later review is awaited (3); a
// back-up over a review lists its findings as superseded (4); each entry
// has at most one line, an overruled finding of the awaited review keeps
// its line, and an id recorded twice gives two lines (5). Counterexamples
// are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import {
  LedgerAnsweredReviewed,
  LedgerFinding,
} from "../../src/domain/account-ledger.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { status } from "../../src/program/status.ts"
import { op } from "../features/account-fixtures.ts"
import { overruled } from "./account-justify-fixtures.ts"
import { backUpTo, copyName, reviewed } from "./account-ledger-fixtures.ts"
import {
  answersF1,
  correction3,
  f1,
  review2,
} from "./account-ledger-sessions.ts"
import { implemented, trees } from "./account-trees.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { type StatusDirectory, statusFiles } from "./status-ledger-directory.ts"
import {
  jsonEntriesOf,
  ledgerContext,
  linesOf,
  nextOver,
} from "./status-ledger-run.ts"

/** `status` and `next` over `events` and `directory`. */
const shown = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory = { [copyName(answersF1)]: answersF1 },
) =>
  Effect.gen(function* () {
    const files = statusFiles(directory)
    const context = ledgerContext(harness, events, files)
    const report = yield* status(context)
    const summary = yield* nextOver(context, files)
    return { report, summary, lines: linesOf(summary), files }
  })

/** The lines of `lines` that name finding `qualifiedId`. */
const linesNaming = (lines: ReadonlyArray<string>, qualifiedId: string) =>
  Arr.filter(lines, (line) => line.startsWith(`finding ${qualifiedId} `))

/** The dispositions in the order the count line gives them. */
const dispositionNames = [
  "overruled",
  "settled",
  "answered, reviewed",
  "answered, not reviewed",
  "not attributable",
  "superseded",
  "open",
]

/** One disposition's count with its words. */
const countOf = (count: number, index: number) =>
  `${String(count)} ${dispositionNames[index] ?? ""}`

/** The count line, each disposition's count in the account's order. */
const counted = (findings: number, counts: ReadonlyArray<number>) => {
  const listed = counts.map(countOf).join("; ")
  return `finding ledger: ${String(findings)} findings: ${listed}`
}

/** The session after correction 3 answered F1 of review 2, F2 left out. */
const corrected = [...implemented, ...review2(), ...correction3()]

/** That session after review 4, which raised nothing. */
const seen = [...corrected, ...reviewed(4, trees.reviewed, [])]

const answeredNotReviewed = (harness: Harness) =>
  Effect.gen(function* () {
    const { lines } = yield* shown(harness, corrected)
    expect(linesNaming(lines, "op-2:F1")).toEqual([
      "finding op-2:F1 major answered, not reviewed",
    ])
    expect(linesNaming(lines, "op-2:F2")).toEqual([
      "finding op-2:F2 minor open",
    ])
    expect(lines).toContain(counted(2, [0, 0, 0, 1, 0, 0, 1]))
  })

const reviewedCountedOnly = (harness: Harness) =>
  Effect.gen(function* () {
    const { report, summary, lines } = yield* shown(harness, seen)
    expect(lines).toContain("awaited review: op-4")
    expect(linesNaming(lines, "op-2:F1")).toEqual([])
    expect(linesNaming(lines, "op-2:F2")).toEqual([
      "finding op-2:F2 minor open",
    ])
    expect(lines).toContain(counted(2, [0, 0, 1, 0, 0, 0, 1]))
    const entries = report.findingLedger.entries
    expect(entries.map(Schema.is(LedgerFinding))).toEqual([true, true])
    expect(entries[0]).toMatchObject({
      qualifiedId: "op-2:F1",
      disposition: new LedgerAnsweredReviewed({
        correction: { opId: op(3), round: 1 },
        reviewOpId: op(4),
      }),
    })
    expect(yield* jsonEntriesOf(summary)).toEqual(entries)
  })

const supersededListed = (harness: Harness) =>
  Effect.gen(function* () {
    const events = [
      ...implemented,
      ...review2(),
      ...backUpTo(1, trees.implemented),
    ]
    const { lines } = yield* shown(harness, events)
    expect(lines).toContain("awaited review: none")
    expect(linesNaming(lines, "op-2:F1")).toEqual([
      "finding op-2:F1 major superseded",
    ])
    expect(linesNaming(lines, "op-2:F2")).toEqual([
      "finding op-2:F2 minor superseded",
    ])
    expect(lines).toContain(counted(2, [0, 0, 0, 0, 0, 2, 0]))
  })

const overruledKeepsLine = (harness: Harness) =>
  Effect.gen(function* () {
    const events = [
      ...implemented,
      ...review2(),
      ...overruled(2, "F2", 1, "not needed"),
    ]
    const { lines } = yield* shown(harness, events)
    expect(lines.filter((line) => line.startsWith("finding op-2:"))).toEqual([
      "finding op-2:F1 major open",
      "finding op-2:F2 minor overruled",
    ])
  })

const repeatedIdTwice = (harness: Harness) =>
  Effect.gen(function* () {
    const awaited = [...implemented, ...review2([f1, f1])]
    const once = yield* shown(harness, awaited)
    expect(linesNaming(once.lines, "op-2:F1")).toEqual([
      "finding op-2:F1 major open",
      "finding op-2:F1 major open",
    ])
    const later = [...awaited, ...reviewed(4, trees.reviewed, [])]
    const after = yield* shown(harness, later)
    expect(linesNaming(after.lines, "op-2:F1")).toEqual([
      "finding op-2:F1 major open",
      "finding op-2:F1 major open",
    ])
    expect(after.report.findingLedger.entries).toHaveLength(2)
  })

describe("the finding ledger in status and next", () => {
  // Fact 1. Counterexample: today's `next`, which says "open" for both.
  it.effect("reads the correction's answer beside the awaited review", () =>
    withHarness({}, answeredNotReviewed),
  )
  // Facts 2 and 3. Counterexamples: a finding that leaves the text and the
  // count, or leaves the JSON; a list built from the awaited review alone.
  it.effect("counts a reviewed answer and lists what is still open", () =>
    withHarness({}, reviewedCountedOnly),
  )
  // Fact 4. Counterexample: findings dropped with their review.
  it.effect("lists a review backed up over as superseded", () =>
    withHarness({}, supersededListed),
  )
  // Fact 5. Counterexamples: the filter applied to the awaited review;
  // lines merged by id; the new list printed beside the old lines.
  it.effect("keeps an overruled finding of the awaited review", () =>
    withHarness({}, overruledKeepsLine),
  )
  it.effect("gives an id recorded twice two lines, and no more", () =>
    withHarness({}, repeatedIdTwice),
  )
})
