// The changes a brief lists as logged earlier in the session (dogfood-37
// rulings 1 and 2): every change of the open session that is not among
// those logged since the review (`postReviewChanges`), and, for each, which
// of its paths the brief's tree has as the change wrote them. Pure: Program
// reads the paths that differ and passes them in.
import { Array as Arr, HashSet, Schema } from "effect"
import {
  ChangeRecorded,
  type PathChange,
  type PostReviewChange,
} from "../domain/change-events.ts"
import type { ComparedPath, EarlierChange } from "../domain/earlier-changes.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpenSession } from "../domain/session-state.ts"

/**
 * The open session's `ChangeRecorded` events in `events`, in log order,
 * whose operations are not among `session.postReviewChanges` (ruling 1):
 * the changes logged before the brief's window, on any line. Another
 * session's change is never one, though it reuses an operation id. A first
 * review, whose window holds every change since the open, has none.
 */
export const earlierChangesOf = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ChangeRecorded> => {
  const shown = HashSet.fromIterable(Arr.map(session.postReviewChanges, opIdOf))
  return Arr.filter(
    Arr.filter(events, Schema.is(ChangeRecorded)),
    (change) =>
      change.sessionId === session.opened.sessionId &&
      !HashSet.has(shown, change.opId),
  )
}

/**
 * `change` with each of its paths, in the change's order, compared against
 * `differing`, the path names that differ between the change's `to` and
 * the brief's tree (ruling 2): a path differs exactly when it is among
 * them; a differing path the change did not write changes nothing.
 */
export const comparedChangeOf = (
  change: ChangeRecorded,
  differing: ReadonlyArray<string>,
): EarlierChange => {
  const differs = HashSet.fromIterable(differing)
  return {
    change,
    paths: Arr.map(change.paths, comparedPath(differs)),
  }
}

/** One of a change's paths, which the tree has unless it `differs`. */
const comparedPath =
  (differs: HashSet.HashSet<string>) =>
  (changed: PathChange): ComparedPath => ({
    changed,
    treeHasIt: !HashSet.has(differs, changed.path),
  })

/** A shown change's operation. */
const opIdOf = (change: PostReviewChange): OpId => change.opId
