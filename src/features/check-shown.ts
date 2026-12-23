// The check that stands on a tree (dogfood-27 rulings 5 and 7): the last
// completed check (one that reads `Passed` or `Failed`, never one whose
// command timed out, dogfood-35) or waiver of the session on it, as
// status's `satisfied` shows it, which the review brief's "Checks on this
// tree" and close's `check` show. Without `checks` configured there is none,
// whatever the log holds, so a target without the block sees what it saw
// before slice G.
import { Array as Arr, Option, Result } from "effect"
import type { ShownCheckItem } from "../domain/check-status.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import type { CheckFactsRead } from "./check-facts.ts"
import { type CheckItem, isWaiver } from "./check-record.ts"
import { type GroupListing, sessionChecksOf } from "./check-status.ts"

/** No listing: a completed check and a waiver are read from the log alone. */
const noListing: GroupListing = Result.succeed(Arr.empty())

/**
 * The check or waiver standing on `tree` among `facts.items`, as status's
 * `satisfied` encodes it (a `ShownCheck` with each entry's name, argv as
 * recorded, ending and duration, or a `ShownWaiver`); none when there is
 * none or `facts.configured` is false. A later `NotRun` on the tree, and
 * any item of another tree, never replaces it.
 */
export const standingCheckOn = (
  facts: CheckFactsRead,
  tree: Revision,
): Option.Option<ShownCheckItem> =>
  facts.configured
    ? sessionChecksOf(facts.items, Option.some(tree), noListing, Arr.empty())
        .satisfied
    : Option.none()

/**
 * The item of `facts.items` that {@link standingCheckOn} shows on `tree`:
 * the check, with its entries' output files, or the waiver; none when
 * nothing stands there.
 */
export const standingItemOn = (
  facts: CheckFactsRead,
  tree: Revision,
): Option.Option<CheckItem> =>
  Option.flatMap(standingCheckOn(facts, tree), (shown) =>
    Arr.findLast(facts.items, (item) => itemOpId(item) === shown.opId),
  )

/** The operation of a check or a waiver. */
const itemOpId = (item: CheckItem): OpId =>
  isWaiver(item) ? item.opId : item.intended.opId
