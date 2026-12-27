// One read, one answer, also when it fails (dogfood-54 ruling 7; owner
// ruling R6). The ledger's one read of a regular handoff directly in the
// state directory fails: in that run every reader gets the failure and none
// reads the handoff again, so no field calls it intact even when a second
// read would succeed. When the read keeps failing, every field but the
// ledger equals what today's readers give, reasons included. Each case runs
// over a stopped review and over a usable review from before
// `FindingsRecorded`, so both the stopped-review path and the digest path
// are judged. Counterexamples: the ledger unreadable while a retried read
// calls the same handoff intact; a failure that changes an existing field.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { status } from "../../src/program/status.ts"
import type { StatusReport } from "../../src/program/status-report.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { finding } from "./account-copy-fixtures.ts"
import { handoffName, stoppedHandoff } from "./account-justify-fixtures.ts"
import { crashedReview, legacyReview } from "./account-ledger-fixtures.ts"
import { inState } from "./account-state-files.ts"
import { implemented, trees } from "./account-trees.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  blindFiles,
  type StatusEntry,
  statusFiles,
} from "./status-ledger-directory.ts"
import {
  ledgerContext,
  nextOver,
  nextWithoutLedger,
  statusWithoutLedger,
} from "./status-ledger-run.ts"

/** Why the handoff's read fails. */
const reason = "EACCES: permission denied"

/** A stopped review's handoff, with F1 in its block. */
const stoppedBytes = stoppedHandoff([finding("F1", "major")])

/** A finished review's handoff, with F1 in its block. */
const legacyBytes = stoppedHandoff([finding("F1", "major")], "Reviewed.")

/** Each case: its name, the session, and the handoff's bytes. */
const cases: ReadonlyArray<
  readonly [string, ReadonlyArray<ProjectEvent>, Uint8Array]
> = [
  [
    "a stopped review",
    [...implemented, ...crashedReview(2, trees.implemented, stoppedBytes)],
    stoppedBytes,
  ],
  [
    "a usable review with no record",
    [...implemented, ...legacyReview(2, trees.implemented, legacyBytes)],
    legacyBytes,
  ],
]

/** Where the handoff is. */
const handoffPath = inState(handoffName(2))

/** The reads of the handoff a run made. */
const handoffReads = (reads: ReadonlyArray<string>) =>
  reads.filter((read) => read.endsWith(` ${handoffPath}`))

/** Whether a report judged review 2's handoff intact. */
const handoffIntact = (report: StatusReport) =>
  report.reports.find((each) => each.opId === "op-2")?.handoffIntact

/** The ledger's entry for the handoff that could not be read. */
const unreadableEntry = [
  {
    _tag: "LedgerUnreadable",
    reviewOpId: "op-2",
    reason: `${handoffPath}: ${reason}`,
  },
]

/**
 * `status` and `next`, each over its own directory holding `entry` as the
 * handoff, the ledger read through `blind` when given, and their traces.
 */
const runsOver = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  entry: StatusEntry,
  blind = false,
) =>
  Effect.gen(function* () {
    const statusRun = statusFiles({ [handoffName(2)]: entry })
    const nextRun = statusFiles({ [handoffName(2)]: entry })
    const ledger = (files: typeof statusRun) =>
      blind ? blindFiles : files.files
    const report = yield* status(
      ledgerContext(harness, events, statusRun, ledger(statusRun)),
    )
    const summary = yield* nextOver(
      ledgerContext(harness, events, nextRun, ledger(nextRun)),
      nextRun,
    )
    return { report, summary, statusRun, nextRun }
  })

/** Today's fields for a handoff whose every read fails with `reason`. */
const today = (harness: Harness, events: ReadonlyArray<ProjectEvent>) =>
  runsOver(harness, events, { readFails: reason }, true)

const failsOnce =
  (events: ReadonlyArray<ProjectEvent>, bytes: Uint8Array) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const entry = { failsOnce: { reason, bytes } }
      const run = yield* runsOver(harness, events, entry)
      expect(handoffReads(run.statusRun.trace.reads)).toEqual([
        `readRegularFile ${handoffPath}`,
      ])
      expect(handoffReads(run.nextRun.trace.reads)).toEqual([
        `readRegularFile ${handoffPath}`,
      ])
      expect(handoffIntact(run.report)).toBe(false)
      expect(run.report.findingLedger.entries).toMatchObject(unreadableEntry)
      const failing = yield* today(harness, events)
      expect(statusWithoutLedger(run.report)).toEqual(
        statusWithoutLedger(failing.report),
      )
      expect(nextWithoutLedger(run.summary)).toEqual(
        nextWithoutLedger(failing.summary),
      )
    })

const keepsFailing =
  (events: ReadonlyArray<ProjectEvent>) => (harness: Harness) =>
    Effect.gen(function* () {
      const run = yield* runsOver(harness, events, { readFails: reason })
      const failing = yield* today(harness, events)
      expect(statusWithoutLedger(run.report)).toEqual(
        statusWithoutLedger(failing.report),
      )
      expect(nextWithoutLedger(run.summary)).toEqual(
        nextWithoutLedger(failing.summary),
      )
      expect(handoffIntact(run.report)).toBe(false)
      expect(run.report.findingLedger.entries).toMatchObject(unreadableEntry)
    })

describe("a failed read of a handoff is the run's one answer", () => {
  it.effect.each(cases)(
    "%s: a read that fails once is not retried",
    ([, events, bytes]) => withHarness({}, failsOnce(events, bytes)),
  )
  it.effect.each(cases)(
    "%s: a read that keeps failing keeps today's fields",
    ([, events]) => withHarness({}, keepsFailing(events)),
  )
})
