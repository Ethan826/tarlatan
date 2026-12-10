// A check's read outcome (dogfood-35 rulings 1, 2 and 6), table-driven over
// the input domain: a recorded `Failed` with any entry of its own op ending
// `TimedOut` reads `NotRun(TimedOut)`, whatever the other entries did and
// wherever the timeout stands among them; a recorded `Failed` with none
// reads `Failed`; `Passed` and every `NotRun` read as recorded, a `TimedOut`
// entry beside them included; a setup that timed out stays
// `NotRun(SetupFailed)`. An entry of another op never counts. `checkOutcome`
// still gives `Failed` for a command that timed out, so the log is
// unchanged. Counterexamples: reading keyed on the recorded outcome alone;
// a `TimedOut` entry overriding a recorded `NotRun`; a mixed check read
// `Failed`; a scan of the first entry only or stopping at the first
// failure; entries of another op counted. All new behavior except the
// `checkOutcome` rows, regression guards that pass on the base.
import { describe, expect, it } from "@effect/vitest"
import { Option, Record } from "effect"
import {
  type CheckEnding,
  CheckNotRunReasons,
  type CheckOutcome,
  Failed,
  Lost,
  NotRun,
  NotStarted,
  Passed,
  Signaled,
  Skipped,
} from "../../src/domain/check-endings.ts"
import type { ReadCheckOutcome } from "../../src/domain/check-read-outcome.ts"
import { checkOutcome, stopsTheRest } from "../../src/features/check-outcome.ts"
import {
  endedOutcome,
  readOutcome,
} from "../../src/features/check-read-outcome.ts"
import { treeA } from "./session-fixtures.ts"
import {
  commandNamed,
  endedWith,
  entryOf,
  one,
  plannedCheckOf,
  setupOf,
  timedCheckOf,
  timedOut,
  timedOutRead,
  zero,
} from "./check-timed-out-fixtures.ts"

/** One row: its name, the recorded outcome, the endings, the reading. */
type Row = readonly [
  string,
  CheckOutcome,
  ReadonlyArray<CheckEnding>,
  ReadCheckOutcome,
]

const some = Option.some
const failed = new Failed()
const passed = new Passed()
const skipped = new Skipped()

/** A recorded `NotRun` for `reason`. */
const notRunFor = (reason: NotRun["reason"]) => new NotRun({ reason })

/** The rows over recorded `Failed` and `Passed`. */
const completedRows: ReadonlyArray<Row> = [
  ["one timeout, the rest 0", failed, [zero, timedOut, zero], timedOutRead],
  ["the timeout first", failed, [timedOut, zero], timedOutRead],
  ["the timeout last", failed, [zero, zero, timedOut], timedOutRead],
  ["a timeout before an exit 1", failed, [zero, timedOut, one], timedOutRead],
  ["a timeout after an exit 1", failed, [zero, one, timedOut], timedOutRead],
  ["no timeout", failed, [zero, one], failed],
  [
    "every other ending",
    failed,
    [
      zero,
      new Signaled({ signal: "SIGKILL" }),
      new NotStarted({ reason: "x" }),
    ],
    failed,
  ],
  ["a stop then skipped", failed, [zero, one, skipped], failed],
  ["no entries", failed, [], failed],
  ["passed", passed, [zero, zero], passed],
  ["a synthetic passed with a timeout", passed, [zero, timedOut], passed],
]

/**
 * Rows per recorded `NotRun` reason, each with a `TimedOut` entry: beside a
 * lost command, and with no `Lost` entry at all (a timeout alone, the
 * timeout first, and a timeout before a skipped entry), so a timeout that
 * overrides a recorded `NotRun` whenever nothing was lost is caught,
 * `OutputUnpublished` included (task review F2 of the correction).
 */
const notRunRows: ReadonlyArray<Row> = Record.values(
  CheckNotRunReasons,
).flatMap((reason): ReadonlyArray<Row> => {
  const recorded = notRunFor(reason)
  const lost = new Lost({ reason: "RunHolderDied" })
  const row = (name: string, endings: ReadonlyArray<CheckEnding>): Row => [
    `NotRun(${reason}), ${name}`,
    recorded,
    endings,
    recorded,
  ]
  return [
    row("a timeout, a lost", [zero, timedOut, lost]),
    row("a timeout, none lost", [zero, timedOut]),
    row("the timeout first", [timedOut, zero]),
    row("a timeout, skipped", [zero, timedOut, skipped]),
  ]
})

describe("a check's read outcome (dogfood-35 rulings 1, 2 and 6)", () => {
  it.each([...completedRows, ...notRunRows])(
    "%s",
    (_name, recorded, endings, reading) => {
      const record = timedCheckOf("ck-1", treeA, endings, Option.some(recorded))
      expect(endedOutcome(record)).toEqual(Option.some(reading))
      const ended = endedWith("ck-1", recorded)
      expect(readOutcome(ended, record.entries)).toEqual(reading)
    },
  )

  it("tells NotRun(TimedOut) from Failed and every recorded NotRun", () => {
    const failing = timedCheckOf("ck-1", treeA, [one], Option.some(failed))
    expect(endedOutcome(failing)).not.toEqual(Option.some(timedOutRead))
    expect(timedOutRead).toMatchObject({ _tag: "NotRun", reason: "TimedOut" })
  })

  it("reads a check with no end as none", () => {
    const running = timedCheckOf("ck-1", treeA, [timedOut], Option.none())
    expect(endedOutcome(running)).toEqual(Option.none())
  })

  it("reads a stopOnFailure timeout, then a skipped one, as TimedOut", () => {
    const shape = {
      setup: Option.some(setupOf),
      commands: [
        commandNamed("lint"),
        commandNamed("verify", true),
        commandNamed("docs"),
      ] as const,
    }
    expect(stopsTheRest(timedOut, true)).toBe(true)
    const recorded = checkOutcome({
      setup: Option.some(zero),
      commands: [zero, timedOut, skipped],
    })
    expect(recorded).toEqual(failed)
    const endings = [zero, zero, timedOut, skipped]
    const record = plannedCheckOf("ck-1", treeA, shape, endings, some(recorded))
    expect(record.entries.map((entry) => [entry.index, entry.name])).toEqual([
      [0, "setup"],
      [1, "lint"],
      [2, "verify"],
      [3, "docs"],
    ])
    expect(endedOutcome(record)).toEqual(some(timedOutRead))
  })

  it("leaves a setup that timed out NotRun(SetupFailed)", () => {
    const shape = {
      setup: Option.some(setupOf),
      commands: [commandNamed("lint"), commandNamed("test")] as const,
    }
    const recorded = checkOutcome({
      setup: Option.some(timedOut),
      commands: [zero, zero],
    })
    const setupFailed = notRunFor(CheckNotRunReasons.SetupFailed)
    expect(recorded).toEqual(setupFailed)
    const endings = [timedOut, zero, zero]
    const record = plannedCheckOf("ck-1", treeA, shape, endings, some(recorded))
    expect(record.entries[0]?.name).toBe("setup")
    expect(record.entries[0]?.ending).toEqual(timedOut)
    expect(endedOutcome(record)).toEqual(some(setupFailed))
  })

  it("never counts an entry of another op", () => {
    const ended = endedWith("ck-1", failed)
    const theirs = [entryOf("ck-1", 0, one), entryOf("ck-2", 1, timedOut)]
    expect(readOutcome(ended, theirs)).toEqual(failed)
  })

  it("still records Failed for a command that timed out", () => {
    expect(
      checkOutcome({ setup: Option.none(), commands: [timedOut] }),
    ).toEqual(failed)
    expect(
      checkOutcome({ setup: Option.some(zero), commands: [timedOut, one] }),
    ).toEqual(failed)
  })
})
