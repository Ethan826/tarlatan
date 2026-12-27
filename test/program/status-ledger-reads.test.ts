// What the finding ledger of `status` and `next` says when a read fails
// (dogfood-54 rulings 5 and 8; new behavior), over a made-up log and state
// directory: a review whose handoff is missing or changed gives an
// unreadable entry, and one with recorded findings still lists them after
// its handoff is lost, every other field and verdict as without the ledger
// (fact 8); a findings copy that cannot be read, and a directory that
// cannot be listed, are named with path and reason in `status`, in
// `next --json` and in `next`'s text (9). What the ledger scans, and when,
// is status-ledger-scan.test.ts. Counterexamples are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { CandidateUnreadable } from "../../src/domain/account-justification.ts"
import { LedgerFinding } from "../../src/domain/account-ledger.ts"
import { type NextReport, NextSummary } from "../../src/domain/next.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { unreadableReasons } from "../../src/program/account-handoff.ts"
import { status } from "../../src/program/status.ts"
import type { StatusReport } from "../../src/program/status-report.ts"
import { finding, utf8 } from "./account-copy-fixtures.ts"
import { handoffName, stoppedHandoff } from "./account-justify-fixtures.ts"
import { copyName, crashedReview } from "./account-ledger-fixtures.ts"
import { answersF1, correction3, review2 } from "./account-ledger-sessions.ts"
import { inState, stateDir } from "./account-state-files.ts"
import { implemented, trees } from "./account-trees.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  blindFiles,
  type StatusDirectory,
  statusFiles,
} from "./status-ledger-directory.ts"
import {
  jsonEntriesOf,
  ledgerContext,
  linesOf,
  nextOver,
  nextWithoutLedger,
  statusAndNext,
  statusWithoutLedger,
} from "./status-ledger-run.ts"

/** The copy of correction 3, under its name. */
const copied: StatusDirectory = { [copyName(answersF1)]: answersF1 }

/** `status` and `next` with the ledger reading nothing, over the same. */
const blind = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory,
) =>
  Effect.gen(function* () {
    const files = statusFiles(directory)
    const context = ledgerContext(harness, events, files, blindFiles)
    const report = yield* status(context)
    const summary = yield* nextOver(context, files)
    return { report, summary }
  })

/** Asserts that the ledger changed nothing else of `status` or `next`. */
const nothingElseChanged = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory,
) =>
  Effect.gen(function* () {
    const seen = yield* statusAndNext(harness, events, directory)
    const without = yield* blind(harness, events, directory)
    expect(statusWithoutLedger(seen.report)).toEqual(
      statusWithoutLedger(without.report),
    )
    expect(nextWithoutLedger(seen.summary)).toEqual(
      nextWithoutLedger(without.summary),
    )
  })

/** Review 2, stopped with F1 in its handoff. */
const stoppedHandoffBytes = stoppedHandoff([finding("F1", "major")])

/** The session after review 2 crashed, its handoff `stoppedHandoffBytes`. */
const crashed = [
  ...implemented,
  ...crashedReview(2, trees.implemented, stoppedHandoffBytes),
]

/** The unreadable entry review 2 gives for `reason`. */
const unreadableFor = (reason: string) => ({
  _tag: "LedgerUnreadable",
  reviewOpId: "op-2",
  reason,
})

const handoffLost = (harness: Harness) =>
  Effect.gen(function* () {
    const handoff = inState(handoffName(2))
    const missing = yield* statusAndNext(harness, crashed, {})
    const why = `no regular file at ${handoff}`
    expect(missing.report.findingLedger.entries).toEqual([unreadableFor(why)])
    expect(yield* jsonEntriesOf(missing.summary)).toEqual([unreadableFor(why)])
    expect(linesOf(missing.summary)).toContain(
      `review op-2: findings unreadable: ${why}`,
    )
    const other = { [handoffName(2)]: utf8("Other bytes.\n") }
    const changed = yield* statusAndNext(harness, crashed, other)
    expect(changed.report.findingLedger.entries).toEqual([
      unreadableFor(unreadableReasons.changed),
    ])
    yield* nothingElseChanged(harness, crashed, {})
    yield* nothingElseChanged(harness, crashed, other)
    const recorded = [...implemented, ...review2()]
    const kept = yield* statusAndNext(harness, recorded, {})
    const kinds = kept.report.findingLedger.entries.map(isFinding)
    expect(kinds).toEqual([true, true])
  })

/** Whether an entry is a finding. */
const isFinding = Schema.is(LedgerFinding)

/** A status report's finding ledger. */
type Ledger = StatusReport["findingLedger"]

/** The ledger of `report` and its problems, as `next` shows them. */
const problemsShown = (ledger: Ledger, summary: NextReport) => ({
  problems: ledger.problems,
  json: Schema.is(NextSummary)(summary) ? summary.findingLedger.problems : [],
  lines: linesOf(summary).filter((line) => line.startsWith("could not read")),
})

const unreadCopyNamed = (harness: Harness) =>
  Effect.gen(function* () {
    const events = [...implemented, ...review2(), ...correction3()]
    const path = inState(copyName(answersF1))
    const failing = { [copyName(answersF1)]: { readFails: "denied" } }
    const copy = yield* statusAndNext(harness, events, failing)
    const denied = new CandidateUnreadable({ path, detail: "denied" })
    expect(problemsShown(copy.report.findingLedger, copy.summary)).toEqual({
      problems: [denied],
      json: [denied],
      lines: [`could not read ${path}: denied`],
    })
    const listing = yield* statusAndNext(harness, events, copied, "refused")
    const listed = problemsShown(listing.report.findingLedger, listing.summary)
    const refused = new CandidateUnreadable({
      path: stateDir,
      detail: "refused",
    })
    expect(listed).toEqual({
      problems: [refused],
      json: [refused],
      lines: [`could not read ${stateDir}: refused`],
    })
  })

describe("what the ledger of status and next says of a failed read", () => {
  // Fact 8. Counterexamples: a crash, a silent skip, a new refusal, or
  // recorded findings thrown away.
  it.effect("names a lost or changed handoff, and changes nothing else", () =>
    withHarness({}, handoffLost),
  )
  // Fact 9. Counterexample: the finding shown as "not attributable" with
  // nothing said about the failed read.
  it.effect("names a copy it could not read and a directory not listed", () =>
    withHarness({}, unreadCopyNamed),
  )
})
