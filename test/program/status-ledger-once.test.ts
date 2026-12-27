// One read, one answer (dogfood-54 ruling 7; fact 10): a stopped review's
// handoff, regular and directly in the state directory, is read once in a
// `status` run and once in a `next` run, and the integrity list, the
// stopped-review reading and the ledger all judge those bytes, though a
// second read would give other bytes. So is a usable review's handoff with
// no `FindingsRecorded`, which no stopped-review reading judges, so the
// integrity list's digest comes from that one read alone (F4 of review
// my65rq5m-kr97d1). A handoff that is a link to the
// right bytes keeps every field and verdict of today, which follows the
// link, and gives an unreadable entry, as `tl account` does.
// Counterexamples: two reads that happen to agree; a link that changes an
// existing field.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { status } from "../../src/program/status.ts"
import type { StatusReport } from "../../src/program/status-report.ts"
import { finding, utf8 } from "./account-copy-fixtures.ts"
import { handoffName, stoppedHandoff } from "./account-justify-fixtures.ts"
import { crashedReview, legacyReview } from "./account-ledger-fixtures.ts"
import { inState } from "./account-state-files.ts"
import { implemented, trees } from "./account-trees.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  blindFiles,
  type StatusDirectory,
  statusFiles,
} from "./status-ledger-directory.ts"
import {
  ledgerContext,
  linesOf,
  nextOver,
  nextWithoutLedger,
  statusWithoutLedger,
} from "./status-ledger-run.ts"

/** The stopped review's handoff, with F1 in its block. */
const handoffBytes = stoppedHandoff([finding("F1", "major")])

/** The session after review 2 stopped, its handoff `handoffBytes`. */
const stopped = [
  ...implemented,
  ...crashedReview(2, trees.implemented, handoffBytes),
]

/** Where the handoff is. */
const handoffPath = inState(handoffName(2))

/** A directory whose handoff gives other bytes after its first read. */
const changing: StatusDirectory = {
  [handoffName(2)]: { changing: [handoffBytes, utf8("Other.\n")] },
}

/** The reads of the handoff a run made. */
const handoffReads = (reads: ReadonlyArray<string>) =>
  reads.filter((read) => read.endsWith(` ${handoffPath}`))

/** Whether a report judged review 2's handoff intact. */
const handoffIntact = (report: StatusReport) =>
  report.reports.find((each) => each.opId === "op-2")?.handoffIntact

const readOnceInStatus = (harness: Harness) =>
  Effect.gen(function* () {
    const files = statusFiles(changing)
    const report = yield* status(ledgerContext(harness, stopped, files))
    expect(handoffReads(files.trace.reads)).toEqual([
      `readRegularFile ${handoffPath}`,
    ])
    expect(handoffIntact(report)).toBe(true)
    expect(Option.isSome(report.incompleteReview)).toBe(true)
    expect(report.findingLedger.entries).toMatchObject([
      { _tag: "LedgerFinding", qualifiedId: "op-2:F1" },
    ])
  })

const readOnceInNext = (harness: Harness) =>
  Effect.gen(function* () {
    const files = statusFiles(changing)
    const summary = yield* nextOver(
      ledgerContext(harness, stopped, files),
      files,
    )
    expect(handoffReads(files.trace.reads)).toEqual([
      `readRegularFile ${handoffPath}`,
    ])
    const plain = statusFiles({ [handoffName(2)]: handoffBytes })
    const once = yield* nextOver(ledgerContext(harness, stopped, plain), plain)
    expect(linesOf(summary)).toEqual(linesOf(once))
    expect(summary).toEqual(once)
    expect(linesOf(summary)).toContain("finding op-2:F1 major open")
  })

/**
 * A finished review from before `FindingsRecorded`, its handoff with F1 in
 * its block: no stopped-review reading judges it, so only the ledger's one
 * read answers the integrity list's digest (F4 of review my65rq5m-kr97d1).
 */
const legacyBytes = stoppedHandoff([finding("F1", "major")], "Reviewed.")

/** The session after the usable review 2, its handoff `legacyBytes`. */
const legacy = [
  ...implemented,
  ...legacyReview(2, trees.implemented, legacyBytes),
]

const digestReadOnce = (harness: Harness) =>
  Effect.gen(function* () {
    const changed: StatusDirectory = {
      [handoffName(2)]: { changing: [legacyBytes, utf8("Other.\n")] },
    }
    const files = statusFiles(changed)
    const report = yield* status(ledgerContext(harness, legacy, files))
    expect(handoffReads(files.trace.reads)).toEqual([
      `readRegularFile ${handoffPath}`,
    ])
    expect(Option.isNone(report.incompleteReview)).toBe(true)
    expect(handoffIntact(report)).toBe(true)
    expect(report.findingLedger.entries).toMatchObject([
      { _tag: "LedgerFinding", qualifiedId: "op-2:F1" },
    ])
    const nextFiles = statusFiles(changed)
    const summary = yield* nextOver(
      ledgerContext(harness, legacy, nextFiles),
      nextFiles,
    )
    expect(handoffReads(nextFiles.trace.reads)).toEqual([
      `readRegularFile ${handoffPath}`,
    ])
    const plain = statusFiles({ [handoffName(2)]: legacyBytes })
    const once = yield* nextOver(ledgerContext(harness, legacy, plain), plain)
    expect(summary).toEqual(once)
  })

const linkKeepsToday = (harness: Harness) =>
  Effect.gen(function* () {
    const linked = { [handoffName(2)]: { link: handoffBytes } }
    const files = statusFiles(linked)
    const context = ledgerContext(harness, stopped, files)
    const report = yield* status(context)
    const summary = yield* nextOver(context, files)
    const blindRun = statusFiles(linked)
    const blind = ledgerContext(harness, stopped, blindRun, blindFiles)
    expect(statusWithoutLedger(report)).toEqual(
      statusWithoutLedger(yield* status(blind)),
    )
    expect(nextWithoutLedger(summary)).toEqual(
      nextWithoutLedger(yield* nextOver(blind, blindRun)),
    )
    expect(handoffIntact(report)).toBe(true)
    expect(report.findingLedger.entries).toMatchObject([
      {
        _tag: "LedgerUnreadable",
        reviewOpId: "op-2",
        reason: `no regular file at ${handoffPath}`,
      },
    ])
  })

describe("one read of a handoff in status and next", () => {
  it.effect("reads a stopped review's handoff once in status", () =>
    withHarness({}, readOnceInStatus),
  )
  it.effect("reads a stopped review's handoff once in next", () =>
    withHarness({}, readOnceInNext),
  )
  it.effect("judges a usable review's handoff digest by that one read", () =>
    withHarness({}, digestReadOnce),
  )
  it.effect("keeps today's fields for a link, the ledger unreadable", () =>
    withHarness({}, linkKeepsToday),
  )
})
