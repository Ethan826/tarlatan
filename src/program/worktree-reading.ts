// The startup worktree check as a command reads it: the recorded worktree,
// its verdict and its HEAD; apart from the other reads of a command start
// because only the worktree commands and `status` need these parts.
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { WorktreeCreated } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { Revision } from "../domain/ids.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import type { SessionCapabilities } from "./session-context.ts"
import type {
  UnreadAtHead,
  WorktreeCheckUnrun,
  WorktreeUnready,
} from "./session-git.ts"

/**
 * The latest `WorktreeCreated` in the log: the recorded supervisor worktree.
 */
export const recordedWorktree = (
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<WorktreeCreated> =>
  Arr.findLast(events, Schema.is(WorktreeCreated))

/**
 * The startup worktree check on the recorded worktree: its HEAD when it
 * passes, or the reason it judged the worktree unready. The attribute
 * check judges the open session's base, or the worktree's HEAD when no
 * session is open, never the base the worktree was created at (batch
 * review B07). The HEAD is only read here: whether it moved from the
 * session's base is the command rules' `HeadMoved` decision (owner
 * ruling of 2026-11-23). A judgment never fails, so a command that does not
 * need the check still runs; a check that could not run fails with its own
 * `WorktreeCheckUnrun`, never turned into a judgment (review item R01); an
 * `UnreadAtHead` fails with its `AttributeSourcesUnread`.
 */
export const worktreeReading = (
  context: {
    readonly capabilities: Pick<SessionCapabilities, "checkWorktree">
  },
  events: ReadonlyArray<ProjectEvent>,
): Effect.Effect<WorktreeReading, WorktreeCheckUnrun> =>
  Effect.catchTag(headedReading(context, events), "UnreadAtHead", (failure) =>
    Effect.fail(failure.unread),
  )

/**
 * {@link worktreeReading}, with an `UnreadAtHead` kept: `status` reads
 * its HEAD beside the unread attribute source (owner finding F3, dogfood-3a).
 */
export const headedReading = (
  context: {
    readonly capabilities: Pick<SessionCapabilities, "checkWorktree">
  },
  events: ReadonlyArray<ProjectEvent>,
): Effect.Effect<WorktreeReading, WorktreeCheckUnrun | UnreadAtHead> =>
  Option.match(recordedWorktree(events), {
    onNone: () =>
      Effect.succeed(
        unreadReading(
          "no supervisor worktree is recorded; run `worktree create`",
        ),
      ),
    onSome: (recorded) =>
      Effect.catchTag(
        Effect.map(
          context.capabilities.checkWorktree(recorded, sessionBase(events)),
          passedReading,
        ),
        "WorktreeUnready",
        unreadyReading,
      ),
  })

/**
 * The startup check as a command reads it: its verdict, the HEAD when it
 * passed or the reason it judged the worktree unready, and the HEAD it
 * read, which an unready worktree whose attribute sources alone were
 * refused keeps too (owner finding F2, dogfood-3a round 1).
 */
export interface WorktreeReading {
  readonly verdict: Result.Result<Revision, string>
  readonly head: Option.Option<Revision>
}

/** A check that passed, read as its HEAD. */
const passedReading = (head: Revision): WorktreeReading => ({
  verdict: Result.succeed(head),
  head: Option.some(head),
})

/** A worktree judged unready before any HEAD was read, with `reason`. */
const unreadReading = (reason: string): WorktreeReading => ({
  verdict: Result.fail(reason),
  head: Option.none(),
})

/**
 * A check that judged the worktree unready, read as its reason and the HEAD it
 * read, if any.
 */
const unreadyReading = (unready: WorktreeUnready) =>
  Effect.succeed<WorktreeReading>({
    verdict: Result.fail(unready.reason),
    head: unready.head,
  })

/** The open session's base revision, if a session is open. */
const sessionBase = (events: ReadonlyArray<ProjectEvent>) =>
  Option.map(
    openSessionOf(foldSession(events).state),
    (session) => session.opened.baseRevision,
  )
