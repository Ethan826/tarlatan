// How `status` shows the open session's checks (shared session record
// design, section 6; dogfood-26 ruling 8): a check in progress, the latest
// check or waiver on the current tree, and the latest that satisfies the
// check gates read (dogfood-27). A check on another tree is never shown as the
// current tree's.
import { Schema } from "effect"
import { CheckArgv, CheckEnding } from "./check-endings.ts"
import { DurationMillis } from "./check-events.ts"
import { ReadCheckOutcome } from "./check-read-outcome.ts"
import { ChangeNote } from "./change-events.ts"
import { OpId, Revision } from "./ids.ts"
import { ProcessId } from "./process.ts"

/**
 * A check with no end whose launcher or holder group is listed
 * (dogfood-26 ruling 5): its operation, the tree it checks, which need not
 * be the current tree (correction F10), the holder of the entry running,
 * none before the first entry starts, and that entry's name.
 */
export const CheckInProgress = Schema.Struct({
  opId: OpId,
  tree: Revision,
  holderPid: Schema.OptionFromOptionalKey(ProcessId),
  command: Schema.OptionFromOptionalKey(Schema.String),
})
/** A check in progress; see {@link CheckInProgress}. */
export type CheckInProgress = typeof CheckInProgress.Type

/** One entry of a shown check: its name, argv, ending and duration. */
export const ShownEntry = Schema.Struct({
  name: Schema.String,
  argv: CheckArgv,
  ending: CheckEnding,
  durationMs: DurationMillis,
})
/** One entry of a shown check; see {@link ShownEntry}. */
export type ShownEntry = typeof ShownEntry.Type

/**
 * A check that ended, or reads as interrupted, on `tree`: its read outcome
 * (`NotRun(TimedOut)` for one whose command timed out, dogfood-35) and
 * every entry it recorded, in order, each with its own ending.
 */
export class ShownCheck extends Schema.TaggedClass<ShownCheck>()("ShownCheck", {
  opId: OpId,
  tree: Revision,
  outcome: ReadCheckOutcome,
  entries: Schema.Array(ShownEntry),
}) {}

/** The owner's waiver of the check of `tree`, with its note. */
export class ShownWaiver extends Schema.TaggedClass<ShownWaiver>()(
  "ShownWaiver",
  {
    opId: OpId,
    tree: Revision,
    note: ChangeNote,
  },
) {}

/** A shown check or waiver; see the members. */
export const ShownCheckItem = Schema.Union([ShownCheck, ShownWaiver])
/** A shown check or waiver; see {@link ShownCheckItem}. */
export type ShownCheckItem = typeof ShownCheckItem.Type

/**
 * The open session's checks as `status` shows them (dogfood-26 ruling 8):
 * `inProgress`, a check with no end that is still running; `latest`, the
 * last check that ended (any outcome), read as interrupted, or was waived
 * on the current tree; `satisfied`, the last completed check (one that
 * reads `Passed` or `Failed`, so never one whose command timed out,
 * dogfood-35) or waiver on the current tree, the rule the check gates, the
 * review brief and close read (dogfood-27); and `listingFailed`, the
 * reason the process listing a check with no end needs could not be
 * read, when it could not, in which case no
 * such check is shown in progress or interrupted. Each is absent when
 * there is none.
 */
export const SessionChecks = Schema.Struct({
  inProgress: Schema.OptionFromOptionalKey(CheckInProgress),
  latest: Schema.OptionFromOptionalKey(ShownCheckItem),
  satisfied: Schema.OptionFromOptionalKey(ShownCheckItem),
  listingFailed: Schema.OptionFromOptionalKey(Schema.String),
})
/** The open session's checks; see {@link SessionChecks}. */
export type SessionChecks = typeof SessionChecks.Type
