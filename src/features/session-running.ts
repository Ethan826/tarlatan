// The running state of the session fold: the open session as the fold builds
// it, and the guard that applies a change only to the session an event
// names. Apart so each group of event steps shares one definition.
import { Option } from "effect"
import type { ClientChosen } from "../domain/client-events.ts"
import type { OpId } from "../domain/ids.ts"
import type { KeptTrees, TreeSource } from "./session-current-tree.ts"
import type { CountedChange } from "./session-changes.ts"
import type { ChangeListRun } from "./change-lists.ts"
import { type OpenSession, SessionEnded } from "../domain/session-state.ts"
import { type SessionLine } from "./session-line-model.ts"

/** The fold's running state: the open session, or the last one's end. */
export interface Running {
  readonly open: Option.Option<OpenRunning>
  readonly ended: Option.Option<SessionEnded>
}

/**
 * An open session as the fold builds it, with its latest rejection and
 * its line (session-line.ts), from which the position, the corrections
 * counted and the reviewed tree are read when the fold ends, and the
 * source of its current tree with the kept open and end trees it resolves
 * against (session-current-tree.ts; dogfood-22 owner ruling 4).
 * `pendingChosen` is a `ClientChosen` folded and not yet taken by its
 * attempt's `Intended`, which follows it in the same batch I (dogfood-23
 * owner ruling 17). `changes` are the session's logged changes, each with
 * the count of attempts intended before it (session-changes.ts; dogfood-25
 * owner ruling 1). `changeLists` is the run of its change lists
 * (change-lists.ts; dogfood-56 ruling 8).
 */
export interface OpenRunning {
  readonly session: OpenSession
  readonly rejected: Option.Option<OpId>
  readonly line: SessionLine
  readonly currentTree: TreeSource
  readonly keptTrees: KeptTrees
  readonly pendingChosen: Option.Option<ClientChosen>
  readonly changes: ReadonlyArray<CountedChange>
  readonly changeLists: ChangeListRun
}

/** Whether `open` is the session `sessionId` names. */
export const names = (open: OpenRunning, sessionId: string): boolean =>
  open.session.opened.sessionId === sessionId

/** Applies `change` only when the event names the open session. */
export const inSession = (
  open: OpenRunning,
  sessionId: string,
  change: (current: OpenRunning) => OpenRunning,
): OpenRunning => (names(open, sessionId) ? change(open) : open)
