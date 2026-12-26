// The finding ledger lists every finding once, in order (dogfood-53, fact
// 9): for any history the commands can produce, generated as the
// session-line property generates them (reviews, corrections, back-ups,
// retries) with several findings to a record, overrules, the handoffs of
// stopped reviews and a task review added (finding-ledger-history.ts), the
// qualified ids of the ledger's rows, in order, equal those an oracle
// written apart takes from the log and the handoffs
// (finding-ledger-oracle.ts). The fixed run is checked to cover a finding
// raised after a retry, a superseded review, a task review in the log whose
// findings never appear, a review's several findings in an order not sorted
// by id, and a stopped review's marked handoff with findings.
// Counterexample: a finding lost, listed twice or out of order, within a
// review or across reviews, with the total still right.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect } from "effect"
import {
  findingAfterRetry,
  holdsTaskReview,
  listsMarkedHandoff,
  listsSuperseded,
  listsUnsortedReview,
} from "./finding-ledger-coverage.ts"
import { historyOf } from "./finding-ledger-history.ts"
import {
  ledgerIds,
  ledgerOf,
  type LedgerRun,
  listsTaskReview,
  oracleIds,
} from "./finding-ledger-oracle.ts"
import {
  choicesArbitrary,
  propertyInput,
  runs,
  seed,
} from "./session-line-launch-checks.ts"

/** Checks one generated history's ledger against the oracle. */
const agreesWithOracle = (choices: ReadonlyArray<number>) => {
  const ledgered = ledgerOf(historyOf(choices))
  expect(ledgerIds(ledgered.entries)).toEqual(oracleIds(ledgered))
  expect(ledgered.entries.length).toBe(ledgerIds(ledgered.entries).length)
  expect(listsTaskReview(ledgered.entries)).toBe(false)
  return true
}

/** Whether a run's ledger leaves the task review out. */
const leavesTaskReviewOut = (ledgered: LedgerRun) =>
  !listsTaskReview(ledgered.entries)

/** The ledger of every history of the property's fixed run. */
const fixedRun = Effect.gen(function* () {
  const ledgered: Array<LedgerRun> = []
  const result = yield* Arbitrary.checkEffect(
    propertyInput,
    ({ choices }) => {
      ledgered.push(ledgerOf(historyOf(choices)))
      return true
    },
    { runs, seed },
  )
  return { result, ledgered }
})

describe("the finding ledger against an oracle", () => {
  it.prop(
    "lists the findings the oracle takes from the events, in its order",
    { choices: choicesArbitrary },
    ({ choices }) => agreesWithOracle(choices),
    { arbitrary: { runs, seed } },
  )

  it.effect(
    "covers a finding after a retry, a superseded review and a task review",
    () =>
      Effect.map(fixedRun, ({ result, ledgered }) => {
        expect(result).toEqual({ _tag: "Passed", runs, discards: 0 })
        expect(Arr.some(ledgered, findingAfterRetry)).toBe(true)
        expect(Arr.some(ledgered, listsSuperseded)).toBe(true)
        expect(Arr.some(ledgered, listsUnsortedReview)).toBe(true)
        expect(Arr.some(ledgered, listsMarkedHandoff)).toBe(true)
        expect(Arr.every(ledgered, holdsTaskReview)).toBe(true)
        expect(Arr.every(ledgered, leavesTaskReviewOut)).toBe(true)
      }),
  )
})
