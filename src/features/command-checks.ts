// What Program observes before a command is decided, and the shape of one
// prerequisite rule over it, apart from the rules themselves.
import { Data, Match, Option } from "effect"
import type { LedgerEntry } from "../domain/account-ledger.ts"
import type { PathChange } from "../domain/change-events.ts"
import type { Client } from "../domain/clients.ts"
import type { Hold } from "../domain/holds.ts"
import type { SnapshotKept } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { SessionState } from "../domain/session-state.ts"
import type { CheckFactsRead } from "./check-facts.ts"
import { Refusal } from "./command-refusals.ts"
import type { StoppedReviewFact } from "./stopped-review-fact.ts"

/**
 * A snapshot taken for this command: its tree, whether it passed the raw
 * checks, and, when it passed and differs from the session's current tree,
 * every path that differs in git's order (dogfood-22 owner ruling 7);
 * empty otherwise.
 */
export interface SnapshotCheck {
  readonly tree: Revision
  readonly passedRawChecks: boolean
  readonly driftPaths: ReadonlyArray<PathChange>
}

/**
 * No snapshot is observed yet: the log phase and the first check judge
 * without one (dogfood-22 owner ruling 6). The snapshot rules judge nothing
 * under it; only an observed snapshot is judged, and every command that
 * needs one judges it again once taken.
 */
export class SnapshotAwaited extends Data.TaggedClass("SnapshotAwaited") {}

/** The snapshot taken for this command, `check`. */
export class SnapshotObserved extends Data.TaggedClass("SnapshotObserved")<{
  readonly check: SnapshotCheck
}> {}

/** A snapshot awaited or observed; see the members. */
export type SnapshotReading = SnapshotAwaited | SnapshotObserved

/**
 * The facts Program observes before deciding a command. `provider` is
 * the client the command would launch and `pinMatches` its version pin;
 * `head` is the supervisor worktree's HEAD, if one was read (none when
 * the command reads none or the worktree check judged the worktree
 * unready); `holds` are the holds in place, with quota holds released by
 * readings already left out; `snapshot` is the snapshot taken for this
 * command, or {@link SnapshotAwaited} before it is taken or when the
 * command takes none; `keptStart` is, for `retry`, the log's
 * `SnapshotKept(KeptAtStart)` of the ended attempt, none when the log has
 * none or the command is not `retry` (dogfood-8b owner ruling 7);
 * `keptTarget` is, for `back-up`, the open session's `SnapshotKept` of the
 * tree its target restores (a review's start, another attempt's end, or
 * the open), none when the log has none or the command is not `back-up`
 * (dogfood-8c owner ruling 5); `checkFacts` are the check facts
 * (dogfood-27 ruling 3): whether `checks` is configured and the session's
 * checks and waivers for `review`, `close --finished`, `check` and `check
 * waive`, and the process listing for the last two; `unconfiguredChecks`
 * for every other command. `stoppedReview` is what the awaited review's
 * handoff shows when that review is unusable (stopped-review-fact.ts;
 * dogfood-34 ruling 2), read for `correct` only; none when nothing was
 * read, the handoff was missing or not at its digest, or the checks are
 * presumed. Only `correct`'s state rule reads it. `ledger` is what the
 * open session's finding ledger lists for the review an `overrule`'s
 * qualified id names (dogfood-55 ruling 10): its entries, read under the
 * lock, or in `next` the whole ledger `status` read; empty when nothing
 * was read, which lists no finding. Of the command rules only `overrule`'s
 * reads this field, and only for a finding outside the awaited review's
 * recorded findings. Step 2 of `change --settles` (dogfood-56 ruling 7)
 * reads the ledger too, by the same lookup, but Program passes it apart
 * from these checks (settle-change.ts).
 */
export interface CommandChecks {
  readonly lockHeld: boolean
  readonly worktreeCheckPassed: boolean
  readonly head: Option.Option<Revision>
  readonly provider: Client
  readonly pinMatches: boolean
  readonly holds: ReadonlyArray<Hold>
  readonly reportsIntact: boolean
  readonly attested: boolean
  readonly snapshot: SnapshotReading
  readonly keptStart: Option.Option<SnapshotKept>
  readonly keptTarget: Option.Option<SnapshotKept>
  readonly checkFacts: CheckFactsRead
  readonly stoppedReview: Option.Option<StoppedReviewFact>
  readonly ledger: ReadonlyArray<LedgerEntry>
}

/** One prerequisite: the reasons it fails for, none when it holds. */
export type Rule = (
  state: SessionState,
  checks: CommandChecks,
) => ReadonlyArray<Refusal>

/** The snapshot observed in `reading`, none while it is awaited. */
export const observedSnapshot = (
  reading: SnapshotReading,
): Option.Option<SnapshotCheck> =>
  Match.valueTags(reading, {
    SnapshotAwaited: () => Option.none<SnapshotCheck>(),
    SnapshotObserved: (observed) => Option.some(observed.check),
  })
