// One ledger, and it decides nothing (dogfood-54 rulings 4 and 5; facts 6
// and 7): for every history of the fixed run of dogfood-53's generator,
// extended to its open session's state directory, copies and handoffs
// written as the commands write them (status-ledger-history.ts), the
// entries of `status`, of `next --json` read back and of `tl account` are
// equal, in order, over the directory as written and over its variants.
// Changing only the copies changes nothing of `status` or `next` but the
// ledger; changing copies and handoffs changes nothing of them but the
// ledger beyond what the same run shows with the ledger reading nothing,
// so the fields that judge a handoff today judge it as today. The run is
// checked to reach a running attempt, a held back-up, a superseded review,
// a stopped review, and "answered, reviewed", "answered, not reviewed" and
// "not attributable". Counterexamples: a second rule for dispositions, or
// inputs built differently; a ledger that changes a verdict or a field.
//
// Changed by dogfood-55: `next` is compared without its `overrule` line,
// which now depends on the ledger, and the line is asserted on its own
// ("Rules", ruling 10). Each history is run over three variants of each
// kind, so each copy and needed handoff is present, missing and changed on
// it, and that is checked per path and history (ruling 11, F2; fact 13).
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"
import { LedgerFinding } from "../../src/domain/account-ledger.ts"
import type { NextReport } from "../../src/domain/next.ts"
import { AttemptIncomplete } from "../../src/domain/session-state.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { dispositionWords } from "../../src/format/account-ledger.ts"
import type { AccountStateFiles } from "../../src/program/account-copies.ts"
import { status } from "../../src/program/status.ts"
import type { StatusReport } from "../../src/program/status-report.ts"
import { Intended } from "../../src/domain/events.ts"
import { type History, historyOf } from "../features/finding-ledger-history.ts"
import {
  propertyInput,
  runs,
  seed,
} from "../features/session-line-launch-checks.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  blindFiles,
  type StatusDirectory,
  statusFiles,
} from "./status-ledger-directory.ts"
import {
  conditionsMet,
  everyCondition,
  type FiledHistory,
  filedHistoryOf,
  turns,
  variantOf,
} from "./status-ledger-history.ts"
import {
  assertOverruleLine,
  nextWithoutOverrule,
} from "./status-ledger-overrule-line.ts"
import {
  accountEntries,
  jsonEntriesOf,
  ledgerContext,
  nextOver,
  statusWithoutLedger,
} from "./status-ledger-run.ts"

/** How long the fixed run may take, in milliseconds. */
const runMillis = 300_000

/** One run of `status` and `next` over a log and a directory. */
interface Shown {
  readonly report: StatusReport
  readonly summary: NextReport
}

/** `status` and `next` over `events` and `directory`. */
const shownOver = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory,
  ledgerFiles?: AccountStateFiles,
) =>
  Effect.gen(function* () {
    const files = statusFiles(directory)
    const context = ledgerContext(harness, events, files, ledgerFiles)
    const report = yield* status(context)
    const summary = yield* nextOver(context, files)
    return { report, summary } satisfies Shown
  })

/**
 * A run without its ledger and `next`'s `overrule` line, for comparing
 * everything else.
 */
const withoutLedger = (shown: Shown) => ({
  report: statusWithoutLedger(shown.report),
  summary: nextWithoutOverrule(shown.summary),
})

/**
 * Asserts that `status`, `next --json` and `tl account` give one ledger,
 * and `next`'s `overrule` line on its own.
 */
const oneLedger = (
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory,
  shown: Shown,
) =>
  Effect.gen(function* () {
    const account = yield* accountEntries(events, statusFiles(directory).files)
    expect(shown.report.findingLedger.entries).toEqual(account)
    expect(yield* jsonEntriesOf(shown.summary)).toEqual(account)
    assertOverruleLine(shown.report, shown.summary)
  })

/**
 * Asserts that each of `names` met all three conditions over `variants`,
 * on this history (fact 13).
 */
const metEveryCondition = (
  filed: FiledHistory,
  variants: ReadonlyArray<StatusDirectory>,
  names: ReadonlyArray<string>,
) => {
  expect(conditionsMet(filed, variants, names)).toEqual(
    names.map(() => everyCondition),
  )
}

/**
 * A generated history and its prefix up to its last launch's intent, a
 * running attempt, as the log holds it while that attempt runs.
 */
const historiesOf = (choices: ReadonlyArray<number>) => {
  const history = historyOf(choices)
  const last = Arr.findLastIndex(history.events, Schema.is(Intended))
  return [history, ...Option.toArray(Option.map(last, runningUpTo(history)))]
}

/** `history` up to and including its event at `last`. */
const runningUpTo =
  (history: History) =>
  (last: number): History => ({
    ...history,
    events: history.events.slice(0, last + 1),
  })

/** Each history of `choices` compared, and their runs. */
const compared = (harness: Harness, choices: ReadonlyArray<number>) => {
  const each = comparedWith(harness, choices.length)
  return Effect.map(Effect.forEach(historiesOf(choices), each), Arr.flatten)
}

/** A history compared with `shift`. */
const comparedWith = (harness: Harness, shift: number) => (history: History) =>
  comparedHistory(harness, history, shift)

/**
 * One history compared (see the module comment), over three variants of
 * each kind, and its runs.
 */
const comparedHistory = (harness: Harness, history: History, shift: number) =>
  Effect.gen(function* () {
    const filed = filedHistoryOf(history)
    const { events } = filed
    const base = yield* shownOver(harness, events, filed.directory)
    yield* oneLedger(events, filed.directory, base)
    const names = [...filed.copies, ...filed.handoffs]
    const copyVariants = turns.map((turn) =>
      variantOf(filed, filed.copies, shift + turn),
    )
    const nameVariants = turns.map((turn) =>
      variantOf(filed, names, shift + 1 + turn),
    )
    metEveryCondition(filed, copyVariants, filed.copies)
    metEveryCondition(filed, nameVariants, names)
    const runsOf: Array<Shown> = [base]
    for (const copiesOnly of copyVariants) {
      const copied = yield* shownOver(harness, events, copiesOnly)
      expect(withoutLedger(copied)).toEqual(withoutLedger(base))
      yield* oneLedger(events, copiesOnly, copied)
      runsOf.push(copied)
    }
    for (const varied of nameVariants) {
      const seen = yield* shownOver(harness, events, varied)
      const blind = yield* shownOver(harness, events, varied, blindFiles)
      expect(withoutLedger(seen)).toEqual(withoutLedger(blind))
      yield* oneLedger(events, varied, seen)
      assertOverruleLine(blind.report, blind.summary)
      runsOf.push(seen)
    }
    return runsOf
  })

/** Every disposition's words among the runs' findings. */
const wordsOf = (shown: ReadonlyArray<Shown>) => {
  const entries = shown.flatMap((each) => each.report.findingLedger.entries)
  const findings = Arr.filter(entries, Schema.is(LedgerFinding))
  return new Set(findings.map((entry) => dispositionWords(entry.disposition)))
}

/** What the run reached of the cases the module comment names. */
const reachedOf = (shown: ReadonlyArray<Shown>) => {
  const reports = shown.map((each) => each.report)
  const words = wordsOf(shown)
  return {
    running: reports.some((each) => Schema.is(AttemptIncomplete)(each.state)),
    heldBackUp: reports.some((each) => Option.isSome(each.heldRestore)),
    stopped: reports.some((each) => Option.isSome(each.incompleteReview)),
    superseded: words.has("superseded"),
    reviewed: words.has("answered, reviewed"),
    notReviewed: words.has("answered, not reviewed"),
    notAttributable: words.has("not attributable"),
  }
}

/** Compares one input's histories, keeping their runs in `shown`. */
const recordedIn =
  (harness: Harness, shown: Array<Shown>) =>
  (input: { readonly choices: ReadonlyArray<number> }) =>
    Effect.map(compared(harness, input.choices), (runsOf) => {
      shown.push(...runsOf)
      return true
    })

const fixedRun = (harness: Harness) =>
  Effect.gen(function* () {
    const shown: Array<Shown> = []
    const result = yield* Arbitrary.checkEffect(
      propertyInput,
      recordedIn(harness, shown),
      { runs, seed },
    )
    expect(result).toEqual({ _tag: "Passed", runs, discards: 0 })
    expect(reachedOf(shown)).toEqual({
      running: true,
      heldBackUp: true,
      stopped: true,
      superseded: true,
      reviewed: true,
      notReviewed: true,
      notAttributable: true,
    })
  })

describe("one finding ledger in status, next and account", () => {
  it.effect(
    "gives the account's entries and changes nothing else",
    () => withHarness({}, fixedRun),
    runMillis,
  )
})
