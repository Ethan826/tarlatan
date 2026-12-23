// The check facts a command's rules read (dogfood-27 ruling 3): whether a
// `checks` block is configured, the open session's checks and waivers from
// the log, and, for `tl check` and `tl check waive` only, the process
// listing's whole result: the checks of every session that still run, or
// the reason the listing could not be read. Program observes them; `next`
// takes them from what `status` read. Apart from command-checks.ts so the
// facts and their reading stay beside the check modules.
import { Array as Arr, Data, Option, Result } from "effect"
import type { GroupedProcess } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionState } from "../domain/session-state.ts"
import { checkAlive, unended } from "./check-liveness.ts"
import {
  type CheckItem,
  type CheckRecord,
  checksIn,
  sessionCheckItems,
} from "./check-record.ts"
import type { GroupListing } from "./check-status.ts"
import { openSessionOf } from "./session-phases.ts"

/**
 * The listing is not read yet, or the command reads none: the listing's
 * rules judge nothing under it (dogfood-27 ruling 3), as the snapshot rules
 * judge nothing while the snapshot is awaited.
 */
export class ListingAwaited extends Data.TaggedClass("ListingAwaited") {}

/**
 * The listing was read, or no check of the log lacks an end so none was
 * needed: `running` holds every check of any session that has no end and
 * whose launcher or holder group is listed (dogfood-26 ruling 5).
 */
export class ListingRead extends Data.TaggedClass("ListingRead")<{
  readonly running: ReadonlyArray<CheckRecord>
}> {}

/** The listing could not be read or decoded, for `reason`. */
export class ListingUnreadable extends Data.TaggedClass("ListingUnreadable")<{
  readonly reason: string
}> {}

/** The listing as a command's rules read it; see the members. */
export type ListingReading = ListingAwaited | ListingRead | ListingUnreadable

/**
 * What the check rules and the check gate read: whether a `checks` block
 * is configured, the open session's checks and waivers in log order (none
 * with no session open), and the listing (see {@link ListingReading}).
 */
export interface CheckFactsRead {
  readonly configured: boolean
  readonly items: ReadonlyArray<CheckItem>
  readonly listing: ListingReading
}

/**
 * The check facts of a command that reads none: no block configured, no
 * checks and the listing awaited, so no check rule refuses anything. Every
 * command but `review`, `close --finished`, `check` and `check waive`
 * judges with these.
 */
export const unconfiguredChecks: CheckFactsRead = {
  configured: false,
  items: Arr.empty(),
  listing: new ListingAwaited(),
}

/**
 * The check facts of the log alone: `configured` as the configuration
 * says, the open session's checks and waivers in `events` (none with no
 * session open in `state`), and the listing awaited. `review`, `close
 * --finished`, and the log phase of `check` and `check waive` judge with
 * these (dogfood-27 rulings 2 and 3).
 */
export const logCheckFacts = (
  configured: boolean,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): CheckFactsRead => ({
  configured,
  items: Option.match(openSessionOf(state), {
    onNone: (): ReadonlyArray<CheckItem> => Arr.empty(),
    onSome: (open) => sessionCheckItems(events, open.opened.sessionId),
  }),
  listing: new ListingAwaited(),
})

/**
 * The listing `listing` as the rules read it, over the checks of `events`:
 * the checks of any session with no end that it shows alive, or its
 * reason when it could not be read.
 */
export const listingReadingOf = (
  events: ReadonlyArray<ProjectEvent>,
  listing: GroupListing,
): ListingReading =>
  Result.match(listing, {
    onFailure: (reason): ListingReading => new ListingUnreadable({ reason }),
    onSuccess: (rows): ListingReading =>
      new ListingRead({ running: runningIn(events, rows) }),
  })

/**
 * The checks of `events`, of any session, that have no end and are alive in
 * `rows`.
 */
export const runningIn = (
  events: ReadonlyArray<ProjectEvent>,
  rows: ReadonlyArray<GroupedProcess>,
): ReadonlyArray<CheckRecord> => Arr.filter(checksIn(events), aliveIn(rows))

/** Whether a check with no end is alive in `rows`. */
const aliveIn =
  (rows: ReadonlyArray<GroupedProcess>) =>
  (record: CheckRecord): boolean =>
    unended(record) && checkAlive(record, rows)
