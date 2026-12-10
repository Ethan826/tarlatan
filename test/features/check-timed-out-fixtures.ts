// Shared values of the dogfood-35 Features tests: a check's entry with any
// ending, a check record of a tree with its entries and its recorded end,
// and the read outcome `NotRun(TimedOut)` as a test spells it. A record's
// entries follow its intent's plan (`plannedEntries`): setup at index 0
// when the intent has one, then each declared command with its own name,
// argv and `stopOnFailure`.
import { Array as Arr, Option } from "effect"
import {
  type CheckEnding,
  type CheckOutcome,
  type CheckSetup,
  type ConfiguredCheck,
  Exited,
  TimedOut,
} from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import {
  CheckReadNotRunReasons,
  NotRunTimedOut,
} from "../../src/domain/check-read-outcome.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import {
  type PlannedEntry,
  plannedEntries,
} from "../../src/features/check-plan.ts"
import type { CheckRecord } from "../../src/features/check-record.ts"
import { sessionId } from "./session-fixtures.ts"

/** The read outcome of a check one of whose commands timed out. */
export const timedOutRead = new NotRunTimedOut({
  reason: CheckReadNotRunReasons.TimedOut,
})

/** An exit with status 0. */
export const zero = new Exited({ code: 0 })

/** An exit with status 1. */
export const one = new Exited({ code: 1 })

/** A command that passed its limit. */
export const timedOut = new TimedOut()

/** A configured setup, its limit 5 s. */
export const setupOf: CheckSetup = { argv: ["true"], timeoutSeconds: 5 }

/** A configured command `name`, its limit 5 s, with `stopOnFailure`. */
export const commandNamed = (
  name: string,
  stopOnFailure = false,
): ConfiguredCheck => ({
  name,
  argv: ["true"],
  timeoutSeconds: 5,
  stopOnFailure,
})

/** What a check's intent declares: its setup, if any, and its commands. */
export interface CheckShape {
  readonly setup: Option.Option<CheckSetup>
  readonly commands: Arr.NonEmptyReadonlyArray<ConfiguredCheck>
}

/** Entry `index` of check `op`, named `name`, ran `argv`, ended `ending`. */
const recordOf = (
  op: string,
  index: number,
  ending: CheckEnding,
  name: string,
  argv: readonly [string, ...Array<string>],
) =>
  new CheckCommandRecorded({
    opId: OpId.make(op),
    index,
    name,
    argv,
    ending,
    durationMs: 10,
    outputFile: Option.none(),
    outputDigest: Option.none(),
  })

/** Entry `index` of check `op`, ended with `ending`. */
export const entryOf = (
  op: string,
  index: number,
  ending: CheckEnding,
  name = `command-${String(index)}`,
) => recordOf(op, index, ending, name, ["true"])

/** The end of check `op` with `outcome`, as the log records it. */
export const endedWith = (op: string, outcome: CheckOutcome) =>
  new CheckEnded({ opId: OpId.make(op), outcome })

/** The record of planned entry `planned` of check `op`, ended `ending`. */
const plannedRecord =
  (op: string) => (planned: PlannedEntry, ending: CheckEnding) =>
    recordOf(op, planned.index, ending, planned.name, planned.argv)

/**
 * A check `op` of `tree` by session `owner` declaring `shape`, its planned
 * entries, setup first, ending with `endings` in order (the first
 * `endings.length` of them, as far as the check got), and ended with
 * `outcome` when given.
 */
export const plannedCheckOf = (
  op: string,
  tree: Revision,
  shape: CheckShape,
  endings: ReadonlyArray<CheckEnding>,
  outcome: Option.Option<CheckOutcome>,
  owner = sessionId,
): CheckRecord => {
  const intended = new CheckIntended({
    sessionId: owner,
    opId: OpId.make(op),
    tree,
    setup: shape.setup,
    commands: shape.commands,
    again: false,
  })
  return {
    intended,
    launcher: Option.none(),
    started: Option.none(),
    entries: Arr.zipWith(plannedEntries(intended), endings, plannedRecord(op)),
    ended: Option.map(outcome, (recorded) => endedWith(op, recorded)),
  }
}

/** One command per ending, none stopping the rest, at least one. */
const commandsFor = (
  endings: ReadonlyArray<CheckEnding>,
): Arr.NonEmptyReadonlyArray<ConfiguredCheck> =>
  Arr.match(endings, {
    onEmpty: () => [commandNamed("command-0")] as const,
    onNonEmpty: (some) =>
      Arr.map(some, (_ending, index) =>
        commandNamed(`command-${String(index)}`),
      ),
  })

/**
 * A check `op` of `tree` by session `owner` with no setup and one command
 * per ending (one when there is none), its entries ending with `endings`,
 * and ended with `outcome` when given.
 */
export const timedCheckOf = (
  op: string,
  tree: Revision,
  endings: ReadonlyArray<CheckEnding>,
  outcome: Option.Option<CheckOutcome>,
  owner = sessionId,
): CheckRecord =>
  plannedCheckOf(
    op,
    tree,
    { setup: Option.none(), commands: commandsFor(endings) },
    endings,
    outcome,
    owner,
  )
