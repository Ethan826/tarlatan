// The one UTC process listing with groups that a check's liveness is judged
// by (dogfood-26 ruling 5): read and decoded, or the reason it could not
// be, never a guess. Admission, `status` and `await` all read it here, and
// only when some check has no end.
import { Array as Arr, Effect, Result } from "effect"
import { UtcZone } from "../domain/launcher.ts"
import { ProcessListingUnreadable } from "../features/command-refusals-check.ts"
import type { CheckRecord } from "../features/check-record.ts"
import { unended } from "../features/check-liveness.ts"
import type { GroupListing } from "../features/check-status.ts"
import { decodeUtcGroupPs } from "../format/utc-start.ts"
import type { ReadProcesses } from "../runtime/processes.ts"
import { CommandRefused } from "./session-errors.ts"

/** A listing with nothing in it, for when no check needs one. */
const noRows: GroupListing = Result.succeed(Arr.empty())

/**
 * The listing `records` need: one UTC listing, read and decoded, when one
 * of them has no end; else an empty one, with no `ps` run. Never fails:
 * a listing that could not be read or decoded is its reason.
 */
export const listingFor = (
  readProcesses: ReadProcesses,
  records: ReadonlyArray<CheckRecord>,
): Effect.Effect<GroupListing> =>
  Arr.some(records, unended)
    ? listingOf(readProcesses(new UtcZone()))
    : Effect.succeed(noRows)

/**
 * The listing `read` gives, decoded; never fails: a listing that could not
 * be read or decoded is its reason.
 */
export const listingOf = <E extends { readonly reason: string }>(
  read: Effect.Effect<string, E>,
): Effect.Effect<GroupListing> =>
  Effect.map(Effect.result(read), decodedListing)

/**
 * The listing's rows, or `CommandRefused` with `ProcessListingUnreadable`
 * naming the reason (dogfood-26 ruling 5).
 */
export const rowsOrRefused = (listing: GroupListing) =>
  Effect.fromResult(Result.mapError(listing, unreadable))

/** A listing read as text, decoded, or the reason either failed. */
const decodedListing = (
  read: Result.Result<string, { readonly reason: string }>,
): GroupListing =>
  Result.flatMap(Result.mapError(read, reasonOf), (text) =>
    Result.mapError(decodeUtcGroupPs(text), reasonOf),
  )

/** A failure's reason. */
const reasonOf = (failure: { readonly reason: string }): string =>
  failure.reason

/** The refusal of a listing that could not be read, for `reason`. */
const unreadable = (reason: string) =>
  new CommandRefused({ reasons: [new ProcessListingUnreadable({ reason })] })
