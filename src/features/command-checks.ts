// What Program observes before a command is decided, and the shape of one
// prerequisite rule over it, apart from the rules themselves.
import { Option } from "effect"
import type { Client } from "../domain/clients.ts"
import type { Hold } from "../domain/holds.ts"
import type { SnapshotKept } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { SessionState } from "../domain/session-state.ts"
import { Refusal } from "./command-refusals.ts"

/**
 * A snapshot taken for this command: its tree, and whether it passed the raw
 * checks.
 */
export interface SnapshotCheck {
  readonly tree: Revision
  readonly passedRawChecks: boolean
}

/**
 * The facts Program observes before deciding a command. `provider` is
 * the client the command would launch and `pinMatches` its version pin;
 * `head` is the supervisor worktree's HEAD, if one was read (none when
 * the command reads none or the worktree check judged the worktree
 * unready); `holds` are the holds in place, with quota holds released by
 * readings already left out; `snapshot` is the snapshot taken for this
 * command, if one was; `keptStart` is, for `retry`, the log's
 * `SnapshotKept(KeptAtStart)` of the ended attempt, none when the log has
 * none or the command is not `retry` (dogfood-8b owner ruling 7);
 * `keptTarget` is, for `back-up`, the open session's `SnapshotKept` of the
 * tree its target restores (a review's start, another attempt's end, or
 * the open), none when the log has none or the command is not `back-up`
 * (dogfood-8c owner ruling 5).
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
  readonly snapshot: Option.Option<SnapshotCheck>
  readonly keptStart: Option.Option<SnapshotKept>
  readonly keptTarget: Option.Option<SnapshotKept>
}

/** One prerequisite: the reasons it fails for, none when it holds. */
export type Rule = (
  state: SessionState,
  checks: CommandChecks,
) => ReadonlyArray<Refusal>
