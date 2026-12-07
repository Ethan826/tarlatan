// What a run of C9's property covers (dogfood-25 owner ruling 4; the
// task's "C9's property test" row), judged on the model of
// back-up-start-model.ts before each back-up: every target kind, the
// parent of a usable and of an unusable last attempt, another attempt of
// the parent's role whose tree differs, a missing start with a kept
// target tree, answers that differ, and a target with no kept tree.
// Split from back-up-start-run.ts for length.
import { Array as Arr, Option } from "effect"
import type { BackUpTarget } from "../../src/domain/session-commands.ts"
import { Roles, type Role } from "../../src/domain/roles.ts"
import { toAttempt } from "../features/line-requests.ts"
import {
  attemptAt,
  isLastParent,
  lastOnLine,
  ownTree,
  pointOf,
  restoredBy,
  runTargets,
  type RunModel,
} from "./back-up-start-model.ts"

/** What a run must cover, so the property cannot pass without it. */
export const StartCoverage = {
  ToOpen: "a back-up to the open",
  ToReview: "a back-up to a review",
  ToImplementation: "a back-up to an implementation",
  ToCorrection: "a back-up to a correction",
  UsableLast: "a back-up to the parent of a usable last attempt",
  UnusableLast: "a back-up to the parent of an unusable last attempt",
  SameRole:
    "a back-up to another attempt of the parent's role, whose tree differs " +
    "from the parent's",
  NoStart: "a back-up to the parent of a last attempt with no kept start",
  Rerun: "the rerun of a held back-up",
  Differs: "a back-up whose two answers differ",
  Unkept: "a target with no kept tree, which noKeptBackUpTree lists",
} as const

/** The role of the attempt a target names; none for the open. */
const roleOf = (model: RunModel, target: BackUpTarget): Option.Option<Role> =>
  Option.flatMap(pointOf(model, target), (n) => roleAt(model, n))

/** The role of attempt `n`. */
const roleAt = (model: RunModel, n: number): Option.Option<Role> =>
  Option.map(attemptAt(model, n), (attempt) => attempt.role)

/** `kind` when `holds`, else nothing. */
const coveredWhen = (holds: boolean, kind: string): ReadonlyArray<string> =>
  holds ? [kind] : []

/** Whether two optional trees are the same tree. */
const sameTree = (
  one: Option.Option<string>,
  other: Option.Option<string>,
): boolean =>
  Option.match(one, {
    onNone: () => Option.isNone(other),
    onSome: (tree) => Option.contains(other, tree),
  })

/**
 * Whether `target` is an attempt of the role of the last attempt's parent,
 * at another position, both attempts and neither the open, and the trees
 * a back-up to each restores are both kept and differ: the case a restore
 * keyed on the role, not the position, gets wrong (finding F5 of review
 * mxdgizrc-u04zr5).
 */
const sameRoleElsewhere = (model: RunModel, target: BackUpTarget) => {
  const parentPoint = Option.flatMap(lastOnLine(model), (last) => last.parent)
  return Option.exists(
    Option.product(parentPoint, pointOf(model, target)),
    ([parentAt, targetAt]) => {
      const mine = restoredBy(model, target)
      const parents = restoredBy(model, toAttempt(parentAt))
      const ofParentRole = (role: Role) =>
        Option.contains(roleAt(model, targetAt), role)
      return (
        parentAt !== targetAt &&
        Option.exists(roleAt(model, parentAt), ofParentRole) &&
        Option.isSome(mine) &&
        Option.isSome(parents) &&
        !sameTree(mine, parents)
      )
    },
  )
}

/** What a back-up to `target` covers in `model`, before it. */
export const backUpCovers = (
  model: RunModel,
  target: BackUpTarget,
): ReadonlyArray<string> => {
  const role = Option.getOrElse(roleOf(model, target), () => "open")
  const last = lastOnLine(model)
  const parent = isLastParent(model, target)
  const start = Option.flatMap(last, (attempt) => attempt.start)
  const own = ownTree(model, target)
  const usableLast = Option.exists(last, (attempt) => attempt.usable)
  return [
    ...coveredWhen(role === "open", StartCoverage.ToOpen),
    ...coveredWhen(role === Roles.Reviewer, StartCoverage.ToReview),
    ...coveredWhen(role === Roles.Implementer, StartCoverage.ToImplementation),
    ...coveredWhen(role === Roles.Corrector, StartCoverage.ToCorrection),
    ...coveredWhen(parent && usableLast, StartCoverage.UsableLast),
    ...coveredWhen(parent && !usableLast, StartCoverage.UnusableLast),
    ...coveredWhen(sameRoleElsewhere(model, target), StartCoverage.SameRole),
    ...coveredWhen(
      parent && Option.isNone(start) && Option.isSome(own),
      StartCoverage.NoStart,
    ),
    ...coveredWhen(
      parent && Option.isSome(start) && !sameTree(start, own),
      StartCoverage.Differs,
    ),
  ]
}

/** {@link StartCoverage.Unkept} when some target of `model` has no tree. */
export const unkeptCovers = (model: RunModel): ReadonlyArray<string> =>
  coveredWhen(
    Arr.some(runTargets(model), (target) =>
      Option.isNone(restoredBy(model, target)),
    ),
    StartCoverage.Unkept,
  )
