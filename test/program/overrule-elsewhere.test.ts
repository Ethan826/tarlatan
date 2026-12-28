// `overrule <reviewOpId>:<findingId>` of any finding of the open session's
// ledger (dogfood-55; new behavior), through Program over a made-up log and
// state directory (overrule-ledger-run.ts): a finding a correction left out
// (fact 1); one of a superseded review, a stopped review and a usable
// review from before `FindingsRecorded` whose handoff holds two json
// blocks, beside the same blocks in an unusable unmarked review, and in a
// stopped review's marked handoff, which is refused as unreadable (3); a
// record listing one id twice (14). The refusals are in
// overrule-elsewhere-refused.test.ts. Counterexamples are named in each
// test.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import {
  LedgerOverruled,
  LedgerUnreadable,
} from "../../src/domain/account-ledger.ts"
import { FindingsUnreadable } from "../../src/features/command-rules.ts"
import { op } from "../features/account-fixtures.ts"
import { handoffName, stoppedHandoff } from "./account-justify-fixtures.ts"
import {
  backUpTo,
  crashedReview,
  legacyReview,
  printedBoth,
  reviewed,
} from "./account-ledger-fixtures.ts"
import { correction3, f1, f2, review2 } from "./account-ledger-sessions.ts"
import { implemented, trees } from "./account-trees.ts"
import {
  dispositionsOf,
  elsewhereOf,
  leftOut,
  leftOutFiles,
  markedTwoBlocks,
  note,
  rulingFor,
  twoBlocks,
} from "./overrule-elsewhere-fixtures.ts"
import {
  type Files,
  overruleOver,
  refusalsOf,
  refusalTags,
  shownAfter,
} from "./overrule-ledger-run.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { jsonEntriesOf } from "./status-ledger-run.ts"

/** Review 2 named by a qualified id. */
const review2Op = Option.some(op(2))

/** `overrule op-2:<findingId>` over `events` and `files`. */
const overruleOf2 =
  (harness: Harness, events: typeof leftOut, files: Files) =>
  (findingId: string) =>
    overruleOver(harness, events, files, findingId, review2Op, note)

const leftOutOverruled = (harness: Harness) =>
  Effect.gen(function* () {
    const run = yield* overruleOf2(harness, leftOut, leftOutFiles)("F2")
    const ruling = rulingFor(2, f2)
    const elsewhere = elsewhereOf(2, "F2")
    expect(run.result).toEqual(Result.succeed(elsewhere))
    expect(run.batches).toEqual([[ruling, elsewhere]])
    expect(run.reads).toEqual([])
    const shown = yield* shownAfter(harness, run.log, leftOutFiles)
    const overrule = { rulingId: ruling.rulingId, ruling: ruling.text, note }
    const expected = [new LedgerOverruled({ overrule })]
    const entries = shown.report.findingLedger.entries
    expect(dispositionsOf(entries, "op-2:F2")).toEqual(expected)
    const json = yield* jsonEntriesOf(shown.summary)
    expect(dispositionsOf(json, "op-2:F2")).toEqual(expected)
    const account = shown.account.findings
    expect(dispositionsOf(account, "op-2:F2")).toEqual(expected)
    const { text } = (yield* printedBoth(shown.account)).text
    expect(text).toContain(`; overruled, ruling R1: ${ruling.text}; note: `)
    expect(text).not.toMatch(/op-2:F2[^\n]*left out; not overruled/)
  })

const supersededOverruled = (harness: Harness) =>
  Effect.gen(function* () {
    const superseded = [
      ...implemented,
      ...review2(),
      ...backUpTo(1, trees.implemented),
    ]
    const run = yield* overruleOf2(harness, superseded, {})("F2")
    expect(run.result).toEqual(Result.succeed(elsewhereOf(2, "F2")))
  })

const stoppedOverruled = (harness: Harness) =>
  Effect.gen(function* () {
    const handoff = stoppedHandoff([f1, f2])
    const events = [
      ...implemented,
      ...crashedReview(2, trees.implemented, handoff),
    ]
    const files = { [handoffName(2)]: handoff }
    const run = yield* overruleOf2(harness, events, files)("F2")
    expect(run.result).toEqual(Result.succeed(elsewhereOf(2, "F2")))
    expect(run.batches[0]?.[0]).toEqual(rulingFor(2, f2))
  })

/**
 * A stopped review's marked handoff with two json blocks, each of which
 * decodes: the ledger reads a stopped review's one block and refuses more
 * (dogfood-39 ruling 3), so the review is unreadable, and `overrule` is
 * refused with the reason the ledger gives and appends nothing. Read by the
 * legacy last-block decoder, F2 would be accepted.
 */
const stoppedTwoBlocksRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const events = [
      ...implemented,
      ...crashedReview(2, trees.implemented, markedTwoBlocks),
    ]
    const files = { [handoffName(2)]: markedTwoBlocks }
    const shown = yield* shownAfter(harness, events, files)
    const ledgerReasons = shown.report.findingLedger.entries
      .filter(Schema.is(LedgerUnreadable))
      .filter((entry) => entry.reviewOpId === op(2))
      .map((entry) => entry.reason)
    expect(ledgerReasons).toHaveLength(1)
    const run = yield* overruleOf2(harness, events, files)("F2")
    expect(run.batches).toEqual([])
    const refusalOf = (reason: string) =>
      new FindingsUnreadable({ reviewOpId: op(2), findingId: "F2", reason })
    expect(refusalsOf(run.result)).toEqual(ledgerReasons.map(refusalOf))
  })

const legacyOverruled = (harness: Harness) =>
  Effect.gen(function* () {
    const legacy = [
      ...implemented,
      ...legacyReview(2, trees.implemented, twoBlocks),
    ]
    const files = { [handoffName(2)]: twoBlocks }
    const run = yield* overruleOf2(harness, legacy, files)("F2")
    expect(run.result).toEqual(Result.succeed(elsewhereOf(2, "F2")))
    expect(run.batches[0]?.[0]).toEqual(rulingFor(2, f2))
    const first = yield* overruleOf2(harness, legacy, files)("X1")
    expect(refusalTags(first.result)).toEqual(["FindingNotListed"])
    const unusable = [
      ...implemented,
      ...crashedReview(2, trees.implemented, twoBlocks),
    ]
    const unmarked = yield* overruleOf2(harness, unusable, files)("F2")
    expect(refusalTags(unmarked.result)).toEqual(["FindingNotListed"])
    expect(unmarked.batches).toEqual([])
  })

const twiceListedOverruled = (harness: Harness) =>
  Effect.gen(function* () {
    const twiceListed = [
      ...implemented,
      ...reviewed(2, trees.implemented, [f1, f2, f1]),
      ...correction3(),
    ]
    const run = yield* overruleOf2(harness, twiceListed, leftOutFiles)("F1")
    expect(run.result).toEqual(Result.succeed(elsewhereOf(2, "F1")))
    const shown = yield* shownAfter(harness, run.log, leftOutFiles)
    const entries = shown.report.findingLedger.entries
    const overruled = dispositionsOf(entries, "op-2:F1").map((disposition) =>
      Schema.is(LedgerOverruled)(disposition),
    )
    expect(overruled).toEqual([true, true])
  })

describe("overrule outside a correction", () => {
  // Fact 1. Counterexamples: today's WrongState; an event the ledger or the
  // justification does not read; a batch appended and then a failure.
  it.effect(
    "overrules a finding the correction left out, in one batch that " +
      "status, next, the account and its justification read",
    () => withHarness({}, leftOutOverruled),
  )

  // Fact 3. Counterexamples: a lookup in FindingsRecorded alone; one
  // decoder for all the cases.
  it.effect("overrules a finding of a superseded review", () =>
    withHarness({}, supersededOverruled),
  )
  it.effect("overrules a finding a stopped review's handoff reports", () =>
    withHarness({}, stoppedOverruled),
  )
  // Fact 3 (review my6l8y1u-5lgh21 F3). Counterexample: the legacy
  // last-block decoder used for a stopped review too.
  it.effect(
    "refuses a stopped review's marked handoff with two valid blocks, " +
      "with the ledger's reason",
    () => withHarness({}, stoppedTwoBlocksRefused),
  )
  it.effect(
    "overrules a finding of a legacy review's last block, and lists none " +
      "of the same blocks in an unusable unmarked review",
    () => withHarness({}, legacyOverruled),
  )

  // Fact 14. Counterexample: one entry left open.
  it.effect("covers both entries of an id a record lists twice", () =>
    withHarness({}, twiceListedOverruled),
  )
})
