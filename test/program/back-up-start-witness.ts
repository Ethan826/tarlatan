// The held-differs witness of C9's callers' check (dogfood-26 ruling 9;
// correction R4(2)): a held back-up whose recorded tree differs from the
// tree a fresh lookup gives. The model has one only after a logged change,
// a launch from the position with its start kept, and a held back-up to
// that launch's parent; the generated steps seldom come in that order, so
// a held back-up step builds the change and the launch itself when the
// model has no such target. Split from back-up-start-run.ts for length.
import { Array as Arr, Option } from "effect"
import { Roles, type Role } from "../../src/domain/roles.ts"
import type { BackUpTarget } from "../../src/domain/session-commands.ts"
import {
  atPosition,
  isLastParent,
  ownTree,
  restoredBy,
  runTargets,
  type RunModel,
} from "./back-up-start-model.ts"
import { changedOnce, keepsAll, launched } from "./back-up-start-steps.ts"

/** The launches the model's state allows at its position. */
export const launchesOf = (model: RunModel): ReadonlyArray<Role> =>
  Option.match(atPosition(model), {
    onNone: () => [Roles.Implementer],
    onSome: (attempt) =>
      !attempt.usable
        ? []
        : attempt.role === Roles.Reviewer
          ? [Roles.Corrector, Roles.Reviewer]
          : [Roles.Reviewer],
  })

/**
 * Whether a held request to `target` records a tree unlike a fresh
 * lookup's: the last attempt's parent with its own tree kept and unlike
 * the tree a back-up to it restores.
 */
export const differs = (model: RunModel, target: BackUpTarget): boolean =>
  isLastParent(model, target) &&
  Option.exists(
    ownTree(model, target),
    (own) => !Option.contains(restoredBy(model, target), own),
  )

/** The first target of `model` a held request to records a differing tree. */
export const differingTarget = (model: RunModel): Option.Option<BackUpTarget> =>
  Arr.findFirst(runTargets(model), (target) => differs(model, target))

/** Whether `model` has a {@link differingTarget}. */
const hasWitness = (model: RunModel): boolean =>
  Option.isSome(differingTarget(model))

/** A launch of `role` from `model`, every tree kept, its outcome usable. */
const keptLaunch =
  (model: RunModel) =>
  (role: Role): RunModel =>
    launched(model, role, 0, keepsAll)

/**
 * `model` made ready for a held back-up to meet the witness (correction
 * R4(2)): unchanged when it already has a {@link differingTarget} or its
 * position allows no launch; else a logged change to a tree no other step
 * uses, then a launch of the first role the position allows, every tree
 * kept and its outcome the first usable one (choice 0). The launch's start
 * is the change's tree, which no attempt's own tree equals, so its parent
 * (the open, whose tree is the open's, or the position, whose own tree is
 * kept unless it is an editing attempt whose end was dropped) records a
 * tree unlike a fresh lookup's. When the parent's own tree was dropped the
 * build gives no witness and `model` is returned unchanged.
 */
export const witnessed = (model: RunModel): RunModel => {
  if (hasWitness(model)) return model
  const changed = changedOnce(model)
  const built = Arr.head(Arr.map(launchesOf(changed), keptLaunch(changed)))
  return Option.getOrElse(Option.filter(built, hasWitness), () => model)
}
