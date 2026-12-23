// The open session's checks as `status` shows them (shared session record
// design, section 6; dogfood-26 ruling 8), pure: the check in progress,
// with the tree it checks, the latest check that ended, reads as
// interrupted or was waived on the current tree, and the latest completed
// check or waiver there. A check's outcome is its read outcome
// (check-read-outcome.ts), so a check whose command timed out is shown as
// `NotRun(TimedOut)` and never as the satisfying one (dogfood-35). Results
// are keyed by tree, so a check on another tree is never shown as the
// current tree's, and a back-up or retry to a checked tree shows that
// check again (design section 9).
import { Array as Arr, Match, Option, Predicate, Result } from "effect"
import {
  CheckNotRunReasons,
  NotRun,
  setupEntryName,
} from "../domain/check-endings.ts"
import type { ReadCheckOutcome } from "../domain/check-read-outcome.ts"
import type {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckIntended,
  CheckWaived,
} from "../domain/check-events.ts"
import {
  type CheckInProgress,
  type SessionChecks,
  ShownCheck,
  type ShownCheckItem,
  type ShownEntry,
  ShownWaiver,
} from "../domain/check-status.ts"
import type { Revision } from "../domain/ids.ts"
import type { GroupedProcess } from "../domain/launcher.ts"
import { isCompleted } from "./check-admission.ts"
import { checkStanding, type CheckStanding } from "./check-liveness.ts"
import { type CheckItem, type CheckRecord, isWaiver } from "./check-record.ts"

/**
 * A UTC listing with groups, decoded, or the reason it could not be read
 * or decoded.
 */
export type GroupListing = Result.Result<ReadonlyArray<GroupedProcess>, string>

/** One item with how it stands: a waiver, and an unknown standing, none. */
interface StandingItem {
  readonly item: CheckItem
  readonly standing: Option.Option<CheckStanding>
}

/** How an interrupted check reads (dogfood-26 ruling 5). */
const interrupted: ReadCheckOutcome = new NotRun({
  reason: CheckNotRunReasons.Interrupted,
})

/**
 * The session's checks for `status` (see the module comment) from its
 * checks and waivers in log order, its current tree, the listing, and
 * every check in the log, of any session (`checksIn`). The check in
 * progress is read from every check, as admission reads it, so a check
 * left running by a closed or replaced session, which refuses `tl check`
 * and `tl check waive` (`CheckStillRunning`), is shown in progress too
 * (correction F3 of review mxe0psfa-jmvtk3); the latest and satisfying
 * ones are the session's own. When the listing failed, a check with no
 * end is neither in progress nor interrupted, and `listingFailed` gives
 * the reason.
 */
export const sessionChecksOf = (
  items: ReadonlyArray<CheckItem>,
  tree: Option.Option<Revision>,
  listing: GroupListing,
  logChecks: ReadonlyArray<CheckRecord>,
): SessionChecks => {
  const standing = Arr.map(items, standingIn(listing))
  const onTree = Arr.filter(standing, onTreeOf(tree))
  const everyCheck = Arr.map(logChecks, standingIn(listing))
  return {
    inProgress: Arr.last(Arr.getSomes(Arr.map(everyCheck, inProgressOf))),
    latest: Arr.last(Arr.getSomes(Arr.map(onTree, shownWhenSettled))),
    satisfied: Arr.last(Arr.getSomes(Arr.map(onTree, shownWhenSatisfying))),
    listingFailed: Result.match(listing, {
      onFailure: (reason) =>
        listingReason(Arr.appendAll(items, logChecks), reason),
      onSuccess: () => Option.none(),
    }),
  }
}

/**
 * The name of a check's entry at `index`: `setup` at 0 when a setup is
 * configured, else the command at its place among the commands.
 */
export const entryName = (
  intended: CheckIntended,
  index: number,
): Option.Option<string> =>
  Option.isSome(intended.setup) && index === 0
    ? Option.some(setupEntryName)
    : commandNameAt(intended, index - setupCount(intended))

/** The name of the command at `position` among the commands. */
const commandNameAt = (
  intended: CheckIntended,
  position: number,
): Option.Option<string> =>
  Option.map(Arr.get(intended.commands, position), (command) => command.name)

/** The number of setup entries: 1 with a setup, 0 without. */
const setupCount = (intended: CheckIntended): number =>
  Option.isSome(intended.setup) ? 1 : 0

/** An item with its standing; none for a waiver or with no listing. */
const standingIn =
  (listing: GroupListing) =>
  (item: CheckItem): StandingItem => ({
    item,
    standing: isWaiver(item) ? Option.none() : standingOfCheck(item, listing),
  })

/**
 * A check's standing: ended from the log alone, else from the listing;
 * none when it has no end and the listing failed.
 */
const standingOfCheck = (
  record: CheckRecord,
  listing: GroupListing,
): Option.Option<CheckStanding> =>
  Option.isSome(record.ended)
    ? Option.some(checkStanding(record, Arr.empty()))
    : Option.map(Result.getSuccess(listing), standingWith(record))

/** A check's standing over the listing `rows`. */
const standingWith =
  (record: CheckRecord) =>
  (rows: ReadonlyArray<GroupedProcess>): CheckStanding =>
    checkStanding(record, rows)

/** Whether an item is about `tree`. */
const onTreeOf =
  (tree: Option.Option<Revision>) =>
  (standing: StandingItem): boolean =>
    Option.contains(tree, itemTree(standing.item))

/** The tree a check or a waiver is about. */
const itemTree = (item: CheckItem): Revision =>
  isWaiver(item) ? item.tree : item.intended.tree

/** A running check as `status` shows it in progress. */
const inProgressOf = (
  standing: StandingItem,
): Option.Option<CheckInProgress> =>
  isWaiver(standing.item) || !isRunning(standing.standing)
    ? Option.none()
    : Option.some(progressOf(standing.item))

/**
 * A check in progress: its operation, its tree, its holder and the name
 * of the entry running. The tree is named because a running check blocks
 * the next whatever the current tree (correction F10), so status shows it
 * on any tree without presenting it as the current tree's. Once the last
 * started entry's `CheckCommandRecorded` is in the log, no entry runs
 * until the next starts, so the command is absent while the check stays
 * in progress (correction F4 of review mxe4ebka-qkut4m).
 */
const progressOf = (record: CheckRecord): CheckInProgress => ({
  opId: record.intended.opId,
  tree: record.intended.tree,
  holderPid: Option.map(record.started, (started) => started.holderPid),
  command: Option.flatMap(
    Option.filter(record.started, notRecordedIn(record)),
    (started) => entryName(record.intended, started.index),
  ),
})

/** Whether the entry `started` has no record yet among `record`'s. */
const notRecordedIn =
  (record: CheckRecord) =>
  (started: CheckCommandStarted): boolean =>
    !Arr.some(record.entries, (entry) => entry.index === started.index)

/**
 * A waiver, or a check that ended or reads as interrupted, as shown; none
 * for a running check or one whose standing is unknown.
 */
const shownWhenSettled = (
  standing: StandingItem,
): Option.Option<ShownCheckItem> =>
  isWaiver(standing.item)
    ? Option.some(waiverShown(standing.item))
    : Option.map(
        Option.flatMap(standing.standing, settledOutcome),
        checkShown(standing.item),
      )

/** A waiver, or a completed check, as shown; none otherwise. */
const shownWhenSatisfying = (
  standing: StandingItem,
): Option.Option<ShownCheckItem> =>
  isWaiver(standing.item) || isCompleted(standing.item)
    ? shownWhenSettled(standing)
    : Option.none()

/** The read outcome a settled check is shown with; none while it runs. */
const settledOutcome = (
  standing: CheckStanding,
): Option.Option<ReadCheckOutcome> =>
  Match.valueTags(standing, {
    CheckEndedWith: (ended) => Option.some(ended.outcome),
    CheckInterrupted: () => Option.some(interrupted),
    CheckRunning: () => Option.none(),
  })

/** Whether a standing is a running check's. */
const isRunning = (standing: Option.Option<CheckStanding>): boolean =>
  Option.exists(standing, Predicate.isTagged("CheckRunning"))

/** A check as shown with `outcome` and its entries in order. */
const checkShown =
  (record: CheckRecord) =>
  (outcome: ReadCheckOutcome): ShownCheckItem =>
    new ShownCheck({
      opId: record.intended.opId,
      tree: record.intended.tree,
      outcome,
      entries: Arr.map(record.entries, shownEntry),
    })

/** One entry as shown: its name, argv, ending and duration. */
const shownEntry = (entry: CheckCommandRecorded): ShownEntry => ({
  name: entry.name,
  argv: entry.argv,
  ending: entry.ending,
  durationMs: entry.durationMs,
})

/** A waiver as shown. */
const waiverShown = (waived: CheckWaived): ShownCheckItem =>
  new ShownWaiver({ opId: waived.opId, tree: waived.tree, note: waived.note })

/** The listing's failure, shown only when a check with no end needs it. */
const listingReason = (
  items: ReadonlyArray<CheckItem>,
  reason: string,
): Option.Option<string> =>
  Arr.some(items, needsListing) ? Option.some(reason) : Option.none()

/** Whether an item is a check with no end. */
const needsListing = (item: CheckItem): boolean =>
  !isWaiver(item) && Option.isNone(item.ended)
