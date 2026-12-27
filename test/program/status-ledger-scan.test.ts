// When the finding ledger of `status` and `next` scans the state directory
// (dogfood-54 ruling 9; new behavior), over a made-up log and state
// directory: a closed session gives an empty ledger, lists nothing and
// reads nothing (fact 11); the directory is listed only for a correction
// whose review has findings, and once in a run (12); a FIFO or a link
// named as a copy is skipped unread, and a regular file gone since its
// lstat is named as a problem (13). Counterexamples are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { CandidateUnreadable } from "../../src/domain/account-justification.ts"
import { emptyFindingLedger } from "../../src/domain/finding-ledger-report.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { goneSinceListed } from "../../src/program/account-copies.ts"
import { status } from "../../src/program/status.ts"
import { closed } from "../features/account-fixtures.ts"
import { finding } from "./account-copy-fixtures.ts"
import { correction, stoppedHandoff } from "./account-justify-fixtures.ts"
import {
  answering,
  copyName,
  crashedReview,
  reviewed,
} from "./account-ledger-fixtures.ts"
import { answersF1, correction3, review2 } from "./account-ledger-sessions.ts"
import { inState, stateDir } from "./account-state-files.ts"
import { implemented, trees } from "./account-trees.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  type StatusDirectory,
  type StatusEntry,
  statusFiles,
} from "./status-ledger-directory.ts"
import {
  jsonEntriesOf,
  ledgerContext,
  linesOf,
  nextOver,
  statusAndNext,
} from "./status-ledger-run.ts"

/** The copy of correction 3, under its name. */
const copied: StatusDirectory = { [copyName(answersF1)]: answersF1 }

/** The session after correction 3 answered F1 of review 2. */
const corrected = [...implemented, ...review2(), ...correction3()]

/** Correction 3's copy as `entry`. */
const copyAs = (entry: StatusEntry): StatusDirectory => ({
  [copyName(answersF1)]: entry,
})

const closedReadsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = crashedReview(
      4,
      trees.reviewed,
      stoppedHandoff([finding("G1", "minor")]),
    )
    const events = [...corrected, ...stopped, closed()]
    const done = yield* statusAndNext(harness, events, copied)
    expect(done.report.findingLedger).toEqual(emptyFindingLedger())
    expect(yield* jsonEntriesOf(done.summary)).toEqual([])
    expect(done.trace.listed).toEqual([])
    expect(done.trace.reads).toEqual([])
    const lines = linesOf(done.summary)
    expect(lines.filter((line) => line.startsWith("finding"))).toEqual([])
  })

/** The listings one `status` and one `next` each made, apart. */
const listingsOf = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory,
) =>
  Effect.gen(function* () {
    const statusRun = statusFiles(directory)
    yield* status(ledgerContext(harness, events, statusRun))
    const nextRun = statusFiles(directory)
    yield* nextOver(ledgerContext(harness, events, nextRun), nextRun)
    return [statusRun.trace.listed, nextRun.trace.listed]
  })

const listedOnlyWhenNeeded = (harness: Harness) =>
  Effect.gen(function* () {
    const unanswered = [...implemented, ...review2()]
    expect(yield* listingsOf(harness, unanswered, copied)).toEqual([[], []])
    const clean = [
      ...implemented,
      ...reviewed(2, trees.implemented, []),
      ...correction3(answering(2, [])),
    ]
    expect(yield* listingsOf(harness, clean, copied)).toEqual([[], []])
    const second = answering(4, [finding("G1", "minor")])
    const twice = [
      ...corrected,
      ...reviewed(4, trees.reviewed, [finding("G1", "minor")]),
      ...correction(5, 4, trees.reviewed, trees.corrected, 2, second),
    ]
    const both = { ...copied, [copyName(second)]: second }
    expect(yield* listingsOf(harness, twice, both)).toEqual([
      [stateDir],
      [stateDir],
    ])
  })

const unsafeCopiesSkipped = (harness: Harness) =>
  Effect.gen(function* () {
    const path = inState(copyName(answersF1))
    const fifo = yield* statusAndNext(harness, corrected, copyAs("fifo"))
    const link = { link: answersF1 }
    const linked = yield* statusAndNext(harness, corrected, copyAs(link))
    for (const run of [fifo, linked]) {
      expect(run.trace.reads.filter((read) => read.endsWith(path))).toEqual([])
      expect(run.report.findingLedger.problems).toEqual([])
    }
    const gone = yield* statusAndNext(harness, corrected, copyAs("gone"))
    expect(gone.report.findingLedger.problems).toEqual([
      new CandidateUnreadable({ path, detail: goneSinceListed }),
    ])
  })

describe("when the ledger of status and next scans the directory", () => {
  // Fact 11. Counterexample: the ledger of the last closed session, or a
  // read made for nothing.
  it.effect("reads nothing for a closed session", () =>
    withHarness({}, closedReadsNothing),
  )
  // Fact 12. Counterexample: a listing on every run, or one per correction.
  it.effect("lists the directory only for a correction to read, once", () =>
    withHarness({}, listedOnlyWhenNeeded),
  )
  // Fact 13. Counterexample: a safe inspection followed by a plain open.
  it.effect("skips a FIFO and a link, and names a file gone since", () =>
    withHarness({}, unsafeCopiesSkipped),
  )
})
