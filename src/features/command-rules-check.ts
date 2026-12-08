// The session rules of `tl check` and `tl check waive` (shared session
// record design, section 4; dogfood-26 rulings 3 and 7): the lock, no held
// restore, a usable attempt awaiting its handoff, the worktree check, a
// snapshot passing the raw checks, and no drift from a known current tree.
// What the configuration and the log's checks refuse (no checks
// configured, a check running, a completed check or a waiver on the tree)
// is check-admission.ts's, since the rules here see neither.
import type { RunCheck, WaiveCheck } from "../domain/session-commands.ts"
import { type Rule } from "./command-checks.ts"
import { lock, stateIs, worktree } from "./command-prerequisites.ts"
import { inState, onCurrentTree } from "./command-rules-drift.ts"
import { heldFor } from "./command-rules-restore.ts"
import { snapshotPasses } from "./command-rules-review.ts"
import { awaitsUsable } from "./session-phases.ts"

/**
 * The rules of `check` and `check waive`, in the order their reasons are
 * reported: the lock, the hold, the state (a usable attempt awaiting its
 * handoff), the worktree check, the snapshot's raw checks, and the current
 * tree (`CurrentTreeUnknown` when it was never kept, `Drift` when the
 * snapshot differs from it). Neither takes a grant, pin or hold check.
 */
export const checkRules = (
  command: RunCheck | WaiveCheck,
): ReadonlyArray<Rule> => [
  lock,
  heldFor(command),
  stateIs(awaitsUsable),
  worktree,
  snapshotPasses,
  inState(awaitsUsable, onCurrentTree),
]
