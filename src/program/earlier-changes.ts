// The comparisons of the changes a brief lists as logged earlier in the
// session (dogfood-37 rulings 2 and 3): for each, in log order, the paths
// that differ between the change's `to` and the brief's tree, read with
// `pathChangesBetween` through the handoff git (`git diff-tree -r -z
// --no-renames <to> <tree>`, no pathspecs), then Features' comparison.
// `review` and `correct` run them while preparing the launch, beside the
// patch reads, before batch I. The first comparison that cannot be read
// stops the command with `EarlierChangeUncompared`, naming the change, so
// no brief ever holds a partial section. No patch is read here.
import { Array as Arr, Effect } from "effect"
import type { ChangeRecorded, PathChange } from "../domain/change-events.ts"
import type { EarlierChange } from "../domain/earlier-changes.ts"
import type { Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  comparedChangeOf,
  earlierChangesOf,
} from "../features/earlier-changes.ts"
import { pathChangesBetween } from "./path-changes.ts"
import {
  type ChangedPathsUnread,
  EarlierChangeUncompared,
} from "./session-errors.ts"
import type { PathChangesGit } from "./session-git.ts"

/**
 * The session's changes logged before the brief's window
 * (`earlierChangesOf`), in log order, each with its paths compared with
 * `tree`: the tree under review, or the snapshot a correction corrects.
 * One run per change, one after another; the first that fails, exits
 * non-zero or prints what does not decode fails with
 * {@link EarlierChangeUncompared} for that change, and none after it runs.
 */
export const earlierChangesCompared = (
  git: PathChangesGit,
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
  tree: Revision,
): Effect.Effect<ReadonlyArray<EarlierChange>, EarlierChangeUncompared> =>
  Effect.forEach(earlierChangesOf(session, events), comparedWith(git, tree))

/** One change compared with `tree`, a failed read naming the change. */
const comparedWith =
  (git: PathChangesGit, tree: Revision) => (change: ChangeRecorded) =>
    Effect.mapBoth(pathChangesBetween(git, change.to, tree), {
      onFailure: uncompared(change),
      onSuccess: compared(change),
    })

/** `change` compared against the differing paths the read returned. */
const compared =
  (change: ChangeRecorded) =>
  (differing: ReadonlyArray<PathChange>): EarlierChange =>
    comparedChangeOf(change, Arr.map(differing, pathOf))

/** The failure for `change` carrying the read's reason. */
const uncompared =
  (change: ChangeRecorded) =>
  (unread: ChangedPathsUnread): EarlierChangeUncompared =>
    new EarlierChangeUncompared({ opId: change.opId, reason: unread.reason })

/** A differing path's name. */
const pathOf = (changed: PathChange): string => changed.path
