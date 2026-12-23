// What the configuration and the log's checks refuse of `tl check` and
// `tl check waive` (shared session record design, section 4; dogfood-26
// rulings 3 and 7), beside the session rules of command-rules-check.ts:
// no checks configured, a check of any session still running, and, on the
// current tree, a completed check (one that reads `Passed` or `Failed`; a
// `NotRun`, `NotRun(TimedOut)` included, or a waiver never counts for
// `check`) unless `--again`, or for a waiver a
// completed check or another waiver. Results are keyed by tree, so a
// back-up or a retry to a checked tree finds that check again (design
// section 9), and a changed configuration does not void it.
import { Array as Arr, Option, Schema } from "effect"
import { Failed, Passed } from "../domain/check-endings.ts"
import type { CheckWaived } from "../domain/check-events.ts"
import type { ReadCheckOutcome } from "../domain/check-read-outcome.ts"
import type { Revision } from "../domain/ids.ts"
import {
  AlreadyChecked,
  AlreadyWaived,
  CheckStillRunning,
  ChecksNotConfigured,
} from "./command-refusals-check.ts"
import type { Refusal } from "./command-refusals.ts"
import { endedOutcome } from "./check-read-outcome.ts"
import { type CheckItem, type CheckRecord, isWaiver } from "./check-record.ts"

/**
 * What the check refusals are decided over: whether `checks` is
 * configured, the session's current tree, the session's checks and
 * waivers in log order, and the checks still running, of any session in
 * the log (dogfood-26 ruling 3: no check in progress is project-wide;
 * only the completed-check rule is per tree).
 */
export interface CheckFacts {
  readonly configured: boolean
  readonly tree: Option.Option<Revision>
  readonly items: ReadonlyArray<CheckItem>
  readonly running: ReadonlyArray<CheckRecord>
}

/**
 * Why `tl check` may not run (dogfood-26 ruling 3), in this order:
 * `ChecksNotConfigured`, a `CheckStillRunning` per running check, and,
 * without `again`, `AlreadyChecked` naming the last completed check on
 * the current tree. None when it may.
 */
export const runRefusals = (
  facts: CheckFacts,
  again: boolean,
): ReadonlyArray<Refusal> => [
  ...notConfigured(facts),
  ...stillRunning(facts),
  ...(again ? Arr.empty() : alreadyChecked(facts)),
]

/**
 * Why `tl check waive` may not run (dogfood-26 ruling 7), in this order:
 * `ChecksNotConfigured`, a `CheckStillRunning` per running check,
 * `AlreadyChecked` for a completed check on the current tree and
 * `AlreadyWaived` for a waiver there. None when it may.
 */
export const waiveRefusals = (facts: CheckFacts): ReadonlyArray<Refusal> => [
  ...notConfigured(facts),
  ...stillRunning(facts),
  ...alreadyChecked(facts),
  ...alreadyWaived(facts),
]

/**
 * The last completed check (`Passed` or `Failed`) on `tree` among `items`,
 * none when there is none or no tree.
 */
export const completedOn = (
  tree: Option.Option<Revision>,
  items: ReadonlyArray<CheckItem>,
): Option.Option<CheckRecord> =>
  Arr.findLast(Arr.filter(items, isCheck), completedCheckOn(tree))

/** The last waiver on `tree` among `items`, none when there is none. */
export const waivedOn = (
  tree: Option.Option<Revision>,
  items: ReadonlyArray<CheckItem>,
): Option.Option<CheckWaived> =>
  Arr.findLast(Arr.filter(items, isWaiver), waiverOn(tree))

/**
 * Whether a check reads `Passed` or `Failed` (dogfood-35 ruling 1): a
 * check recorded `Failed` whose command timed out reads
 * `NotRun(TimedOut)` and is not completed.
 */
export const isCompleted = (record: CheckRecord): boolean =>
  Option.exists(endedOutcome(record), completedOutcome)

/** Whether an item is a check, not a waiver. */
export const isCheck = (item: CheckItem): item is CheckRecord => !isWaiver(item)

/**
 * A `CheckStillRunning` per check of `running`, naming its last holder:
 * the listing's part of {@link runRefusals} and {@link waiveRefusals}.
 */
export const runningRefusals = (
  running: ReadonlyArray<CheckRecord>,
): ReadonlyArray<Refusal> => Arr.map(running, runningRefusal)

/** Whether a check is on `tree` and completed. */
const completedCheckOn =
  (tree: Option.Option<Revision>) =>
  (record: CheckRecord): boolean =>
    Option.contains(tree, record.intended.tree) && isCompleted(record)

/** Whether a waiver is of `tree`. */
const waiverOn =
  (tree: Option.Option<Revision>) =>
  (waived: CheckWaived): boolean =>
    Option.contains(tree, waived.tree)

/** Whether a read outcome is `Passed` or `Failed`. */
const completedOutcome = (outcome: ReadCheckOutcome): boolean =>
  Schema.is(Passed)(outcome) || Schema.is(Failed)(outcome)

/** `ChecksNotConfigured` when no `checks` block is configured. */
const notConfigured = (facts: CheckFacts): ReadonlyArray<Refusal> =>
  facts.configured ? Arr.empty() : [new ChecksNotConfigured()]

/** A `CheckStillRunning` per running check, naming its last holder. */
const stillRunning = (facts: CheckFacts): ReadonlyArray<Refusal> =>
  runningRefusals(facts.running)

/** The refusal of one running check. */
const runningRefusal = (record: CheckRecord): Refusal =>
  new CheckStillRunning({
    opId: record.intended.opId,
    holderPid: Option.map(record.started, (started) => started.holderPid),
  })

/** `AlreadyChecked` naming the last completed check on the tree. */
const alreadyChecked = (facts: CheckFacts): ReadonlyArray<Refusal> =>
  Option.match(completedOn(facts.tree, facts.items), {
    onNone: () => Arr.empty(),
    onSome: (record) => [new AlreadyChecked({ opId: record.intended.opId })],
  })

/** `AlreadyWaived` naming the last waiver on the tree. */
const alreadyWaived = (facts: CheckFacts): ReadonlyArray<Refusal> =>
  Option.match(waivedOn(facts.tree, facts.items), {
    onNone: () => Arr.empty(),
    onSome: (waived) => [new AlreadyWaived({ opId: waived.opId })],
  })
