// The current-tree model's diverged state (dogfood-23 correction finding
// F3, owner ruling 13). After a review whose end the work tree moved to,
// the work tree holds a tree unlike the known current one. A correction
// launched from there and ended by the owner keeps its start on the moved
// tree, so its retry restores a tree unlike the current one: the step
// `TreeCoverage.RetryTreeDiffers` needs, with both trees known. The run
// gives those launches a group of their own so that its fixed run reaches
// that retry; each is a launch the base model already allows in the
// state, wrapped as every launch is.
import { Array as Arr, Option } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { actionGroupsOf } from "./session-model-groups.ts"
import type { ModelAction } from "./session-model-state.ts"
import { wrapped } from "./session-model-tree-restore.ts"
import type { TreeAction, TreeModel } from "./session-model-tree.ts"

/** Whether the work tree holds a tree unlike the known current one. */
const diverged = (model: TreeModel): boolean =>
  Option.exists(model.expected, (tree) => tree !== model.base.worktree)

/** Whether `action` launches a correction that the owner ends. */
const launchesOwnerEndedCorrection = (
  model: TreeModel,
  action: ModelAction,
): boolean => {
  const after = action.apply(model.base)
  const launched = Arr.length(after.attempts) > Arr.length(model.base.attempts)
  return (
    launched &&
    Option.exists(
      Arr.last(after.attempts),
      (a) => a.role === Roles.Corrector && Option.isNone(a.outcome),
    )
  )
}

/** Every action the base model allows in `model`'s state. */
const baseActions = (model: TreeModel): ReadonlyArray<ModelAction> =>
  Arr.flatMap(actionGroupsOf(model.base), (group) => group.actions)

/**
 * In the diverged state, the corrections the base model allows there that
 * the owner ends, wrapped as launches; none in any other state.
 */
export const divergedLaunches = (
  model: TreeModel,
): ReadonlyArray<TreeAction> =>
  diverged(model)
    ? Arr.flatMap(
        Arr.filter(baseActions(model), (action) =>
          launchesOwnerEndedCorrection(model, action),
        ),
        (action: ModelAction) => wrapped(model, action),
      )
    : []
