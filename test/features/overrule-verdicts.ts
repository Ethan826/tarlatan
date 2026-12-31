// `overrule` in the check of fact 10 (dogfood-56 ruling 1; review
// my9ekknj-kbdqgt F1; dogfood-57 fact 1): `overrule` of each finding the
// ledger lists, named by its qualified id, judged after a log with a ledger
// the caller passes. settlement-rules-checks.ts passes each log its own
// ledger, through a `Judge` that a test may replace with one that records
// the state and the ledger of each verdict, so the test sees which ledger
// each verdict of the comparison received (review my9kjgqb-l9h6k6 F4).
import { Option, Schema } from "effect"
import {
  LedgerFinding,
  type LedgerEntry,
} from "../../src/domain/account-ledger.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { allowed } from "../../src/features/command-rules.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import { ledgerOf } from "./finding-ledger-oracle.ts"

/** How the check judges an `overrule`: the rules, or a test's recorder. */
export type Judge = typeof allowed

/** The ledger of `events`, no handoff read. */
export const ownLedger = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<LedgerEntry> =>
  ledgerOf({ events, steps: [events], handoffs: new Map() }).entries

/**
 * `overrule` of each finding the ledger after `events` lists, named by its
 * qualified id (review my9ekknj-kbdqgt F1), in the ledger's order.
 */
export const explicitOverrulesOf = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<Overrule> =>
  ownLedger(events).filter(Schema.is(LedgerFinding)).map(overruleOf)

/** `overrule` of `finding`, named by its qualified id. */
const overruleOf = (finding: LedgerFinding) =>
  new Overrule({
    findingId: finding.findingId,
    reviewOpId: Option.some(finding.reviewOpId),
  })

/** The verdicts of `overrules` after `events`, by `judge` with `ledger`. */
export const overrulesJudged = (
  events: ReadonlyArray<ProjectEvent>,
  ledger: ReadonlyArray<LedgerEntry>,
  overrules: ReadonlyArray<Overrule>,
  judge: Judge,
) => {
  const { state } = foldSession(events)
  const checks = { ...good, ledger }
  return overrules.map((overrule) => judge(overrule, state, checks))
}

/**
 * The verdict of `overrule` after `events`, judged with the ledger of
 * `events` itself, as Program reads it from the log it judges.
 */
export const overruleVerdict = (
  events: ReadonlyArray<ProjectEvent>,
  overrule: Overrule,
) =>
  allowed(overrule, foldSession(events).state, {
    ...good,
    ledger: ownLedger(events),
  })
