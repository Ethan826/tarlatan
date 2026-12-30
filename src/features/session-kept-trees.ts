// The kept trees the current tree's source resolves against (shared
// session record design, section 1; dogfood-22 owner ruling 4), stepped
// over the open session's events. Apart from session-current-tree.ts,
// which re-exports them, so that module stays within its length
// (dogfood-56 ruling 17).
import { HashMap, Match, Option } from "effect"
import type { SnapshotKept } from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionId } from "../domain/session.ts"

/**
 * The kept trees a source resolves against, and only those: the open
 * session's latest `KeptAtOpen` tree and its latest `KeptAtEnd` tree for
 * each attempt. A change's tree is its `ChangeRecorded`'s `to` and a
 * start's is never read, so neither is held, and each step costs no copy
 * of the history (F4 of review mxbvqw33-4dt0dy).
 */
export interface KeptTrees {
  readonly open: Option.Option<Revision>
  readonly ends: HashMap.HashMap<OpId, Revision>
}

/** No tree kept yet. */
export const noKeptTrees = (): KeptTrees => ({
  open: Option.none(),
  ends: HashMap.empty(),
})

/**
 * The kept trees of the open session `sessionId` after `event`: its
 * `SnapshotKept` at its open, or at an attempt's end, replaces the tree
 * held there, the latest counting; another session's, and any other point
 * or event, changes nothing.
 */
export const keptStep = (
  sessionId: SessionId,
  kept: KeptTrees,
  event: ProjectEvent,
): KeptTrees =>
  Match.value(event).pipe(
    Match.tag("SnapshotKept", (snapshot) =>
      snapshot.sessionId === sessionId ? withKept(kept, snapshot) : kept,
    ),
    Match.orElse(() => kept),
  )

/** `kept` with `snapshot`'s tree held at its point, when it is held. */
const withKept = (kept: KeptTrees, snapshot: SnapshotKept): KeptTrees =>
  Match.valueTags(snapshot.point, {
    KeptAtOpen: () => ({ ...kept, open: Option.some(snapshot.tree) }),
    KeptAtEnd: (end) => ({
      ...kept,
      ends: HashMap.set(kept.ends, end.opId, snapshot.tree),
    }),
    KeptAtStart: () => kept,
    KeptAtChange: () => kept,
  })
