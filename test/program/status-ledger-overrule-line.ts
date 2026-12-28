// `next`'s `overrule` line beside the finding ledger (dogfood-55 ruling 10,
// "Rules"): the line now depends on what the ledger reads, the one
// exception to dogfood-54's ruling 5, so the property of dogfood-54's fact
// 7 compares `next` without it and asserts it on its own: the finding
// ruling 2 names, chosen here from `status`'s report by the ruling's words
// rather than through `overruleTarget`, and the verdict `overrule`'s rules
// give with the ledger `status` read as their fact.
import { expect } from "@effect/vitest"
import { Array as Arr, Option, Schema, Struct } from "effect"
import {
  LedgerFinding,
  LedgerOpen,
  LedgerSuperseded,
} from "../../src/domain/account-ledger.ts"
import { findingReference } from "../../src/domain/findings.ts"
import {
  type AwaitedFinding,
  JudgedCommand,
  type NextLine,
  type NextReport,
  NextSummary,
  placeholderFindingId,
} from "../../src/domain/next.ts"
import { copyableArgument } from "../../src/domain/printable.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { nextVerdict } from "../../src/features/next.ts"
import { awaitsCorrection } from "../../src/features/session-phases.ts"
import { ownerChecks } from "../../src/program/command-start.ts"
import type { StatusReport } from "../../src/program/status-report.ts"

/** The bare placeholder, offered when no finding may be. */
const placeholder = new Overrule({
  findingId: placeholderFindingId,
  reviewOpId: Option.none(),
})

/** Whether `line` is the `overrule` line. */
const isOverruleLine = (line: NextLine): boolean =>
  Schema.is(JudgedCommand)(line) && Schema.is(Overrule)(line.command)

/**
 * `next`'s report without its finding ledger and its `overrule` line, to
 * compare the rest exactly.
 */
export const nextWithoutOverrule = (report: NextReport) =>
  Schema.is(NextSummary)(report)
    ? {
        ...Struct.omit(report, ["findingLedger"]),
        lines: report.lines.filter((line) => !isOverruleLine(line)),
      }
    : report

/** Whether a judged line is the `overrule` line. */
const judgesOverrule = (judged: JudgedCommand) =>
  Schema.is(Overrule)(judged.command)

/** `report`'s `overrule` line; none for a missing state. */
const overruleLineOf = (report: NextReport): Option.Option<JudgedCommand> => {
  const judged = Schema.is(NextSummary)(report)
    ? report.lines.filter(Schema.is(JudgedCommand))
    : []
  return Arr.findFirst(judged, judgesOverrule)
}

/** The qualified overrule a finding's qualified id names. */
const overruleNaming = (qualifiedId: string) => {
  const reference = findingReference(qualifiedId)
  return new Overrule({
    findingId: reference.findingId,
    reviewOpId: reference.reviewOpId,
  })
}

/** Whether an awaited finding's id may be offered as an argument. */
const offeredAwaited = (finding: AwaitedFinding) =>
  copyableArgument(findingReference(finding.qualifiedId).findingId)

/**
 * Ruling 2's choice with a correction awaited: of the awaited review's
 * findings whose id may be offered, the first not overruled, else the
 * first.
 */
const awaitedChoice = (report: StatusReport) => {
  const offered = report.awaitedFindings.filter(offeredAwaited)
  const open = offered.filter((finding) => !finding.overruled)
  const chosen = Arr.head([...open, ...offered])
  return Option.map(chosen, (finding) => overruleNaming(finding.qualifiedId))
}

/** Whether a ledger entry is open or superseded, with an offered id. */
const offeredOpen = (entry: LedgerFinding) =>
  copyableArgument(entry.findingId) &&
  (Schema.is(LedgerOpen)(entry.disposition) ||
    Schema.is(LedgerSuperseded)(entry.disposition))

/**
 * Ruling 2's choice with none awaited: the first finding of the ledger
 * that is open or superseded and whose id may be offered.
 */
const ledgerChoice = (report: StatusReport) => {
  const findings = report.findingLedger.entries.filter(Schema.is(LedgerFinding))
  const chosen = Arr.findFirst(findings, offeredOpen)
  return Option.map(chosen, (entry) => overruleNaming(entry.qualifiedId))
}

/** The `overrule` ruling 2 names over `report`; the placeholder for none. */
export const expectedOverrule = (report: StatusReport): Overrule => {
  const awaited = awaitsCorrection(report.state)
  const chosen = awaited ? awaitedChoice(report) : ledgerChoice(report)
  return Option.getOrElse(chosen, () => placeholder)
}

/**
 * Asserts `summary`'s `overrule` line on its own, over `report`, the
 * status of the same run: the finding ruling 2 names, and the verdict the
 * command's rules give with `report`'s ledger as their fact.
 */
export const assertOverruleLine = (
  report: StatusReport,
  summary: NextReport,
) => {
  const expected = expectedOverrule(report)
  const checks = {
    ...ownerChecks(true, []),
    ledger: report.findingLedger.entries,
  }
  const line = overruleLineOf(summary)
  expect(Option.map(line, (judged) => judged.command)).toEqual(
    Option.some(expected),
  )
  expect(Option.map(line, (judged) => judged.verdict)).toEqual(
    Option.some(nextVerdict(expected, report.state, checks)),
  )
}
