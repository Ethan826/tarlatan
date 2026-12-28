// Fact 5 of dogfood-55 through Program, as `tl account` prints it (review
// my6kbe5p-e48kp6 F5): review 2 raises F1 and F2 and a correction follows;
// `overrule op-2:F1` and `op-2:F2` each append an overrule elsewhere with
// the first note; a back-up to review 2 makes it the awaited review; then
// `overrule F1` and `overrule F2`, by bare id, each append
// `FindingOverruled` with the later note. The rendered justification line
// of each finding gives the later ruling and note, and never the first;
// the ledger gives the same. Counterexamples: the first note shown; a
// justification that takes the overrules elsewhere alone; a finding stuck
// between the two refusals. The rules of the same case are in
// test/features/overrule-elsewhere-backup.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import { LedgerOverruled } from "../../src/domain/account-ledger.ts"
import { FindingOverruled, Finished } from "../../src/domain/events.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import type { Finding } from "../../src/domain/findings.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { overruleText } from "../../src/features/rulings.ts"
import { op } from "../features/account-fixtures.ts"
import { backUpTo, printedBoth } from "./account-ledger-fixtures.ts"
import { f1, f2 } from "./account-ledger-sessions.ts"
import { trees } from "./account-trees.ts"
import {
  dispositionsOf,
  leftOut,
  leftOutFiles,
} from "./overrule-elsewhere-fixtures.ts"
import {
  bare,
  overruleOver,
  refusalTags,
  shownAfter,
} from "./overrule-ledger-run.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"

/**
 * `leftOut` with review 2 asking for changes, as a review a correction
 * follows does, so a back-up to it makes it the awaited review.
 */
const changesAsked: ReadonlyArray<ProjectEvent> = leftOut.map((event) =>
  Schema.is(Finished)(event) && event.opId === op(2)
    ? new Finished({
        opId: event.opId,
        outcome: new ChangesRequested(),
        endedAt: event.endedAt,
      })
    : event,
)

/** The note of the overrules elsewhere. */
const firstNote = "Answered by a logged change."

/** The note of the overrules during the awaited correction. */
const laterNote = "Overruled again once the review was awaited."

/** `overrule [op-2:]<finding.id> --note <note>` over `events`. */
const overruled = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  finding: Finding,
  qualified: boolean,
  note: string,
) =>
  Effect.gen(function* () {
    const reviewOpId = qualified ? Option.some(op(2)) : bare
    const run = yield* overruleOver(
      harness,
      events,
      leftOutFiles,
      finding.id,
      reviewOpId,
      note,
    )
    expect(refusalTags(run.result), `${finding.id}, ${note}`).toEqual([])
    expect(Result.isSuccess(run.result) ? [] : [run.result]).toEqual([])
    return run.log
  })

/**
 * The justification lines of finding `id` of review 2 in `text`: those of
 * a row, `- row <n>, <step>: finding op-2:<id> (...`.
 */
const justifiedLinesOf = (text: string, id: string) =>
  text
    .split("\n")
    .filter(
      (line) =>
        line.startsWith("- row ") && line.includes(`: finding op-2:${id} (`),
    )

/** The ledger's line of finding `id` of review 2 in `text`. */
const ledgerLinesOf = (text: string, id: string) =>
  text.split("\n").filter((line) => line.startsWith(`- finding op-2:${id} (`))

/** The later overrule of `finding`, as ruling R`m` shows it. */
const laterShown = (finding: Finding, m: number) =>
  `overruled, ruling R${String(m)}: ` +
  `${overruleText(op(2), finding, laterNote)}; note: ${laterNote}`

const laterShownChecked = (harness: Harness) =>
  Effect.gen(function* () {
    const first = yield* overruled(harness, changesAsked, f1, true, firstNote)
    const both = yield* overruled(harness, first, f2, true, firstNote)
    const backedUp = [...both, ...backUpTo(2, trees.implemented)]
    const again = yield* overruled(harness, backedUp, f1, false, laterNote)
    const log = yield* overruled(harness, again, f2, false, laterNote)
    expect(log.filter(Schema.is(FindingOverruled))).toHaveLength(2)
    const shown = yield* shownAfter(harness, log, leftOutFiles)
    const { text } = (yield* printedBoth(shown.account)).text
    for (const [finding, m] of [
      [f1, 3],
      [f2, 4],
    ] as const) {
      const justified = justifiedLinesOf(text, finding.id)
      expect(justified).toHaveLength(1)
      for (const line of justified) {
        expect(line.endsWith(`; ${laterShown(finding, m)}`)).toBe(true)
        expect(line).not.toContain(firstNote)
      }
      const ledger = ledgerLinesOf(text, finding.id)
      expect(ledger).toHaveLength(1)
      expect(ledger[0]?.endsWith(`: ${laterShown(finding, m)}`)).toBe(true)
      expect(ledger[0]).not.toContain(firstNote)
      const entries = shown.report.findingLedger.entries
      const [disposition] = dispositionsOf(entries, `op-2:${finding.id}`)
      expect(Schema.is(LedgerOverruled)(disposition)).toBe(true)
      expect(disposition).toMatchObject({ overrule: { note: laterNote } })
    }
  })

describe("an overrule elsewhere, a back-up, then an overrule again", () => {
  it.effect("prints the later ruling and note in the justification", () =>
    withHarness({}, laterShownChecked),
  )
})
