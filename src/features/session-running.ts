// The running state of the session fold: the open session as the fold builds
// it, and the guard that applies a change only to the session an event
// names. Apart so each group of event steps shares one definition.
import { Option } from "effect"
import type { OpId } from "../domain/ids.ts"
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
 * counted and the reviewed tree are read when the fold ends.
 */
export interface OpenRunning {
  readonly session: OpenSession
  readonly rejected: Option.Option<OpId>
  readonly line: SessionLine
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
