// The current-tree model's launches (dogfood-22 owner ruling 4, the task's
// test row F7): each launch of the base model in every way it may keep its
// end (as tarlatan does, not at all when the end snapshot failed, or, for a
// review, on a tree the work tree moved to while it ran), the tree each
// makes current, and what each covers.
import { Array as Arr, Option, Schema } from "effect"
import { SnapshotKept } from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  type Model,
  type ModelAction,
  type ModelAttempt,
} from "./session-model-state.ts"
import { isUsable, keptEndIn } from "./session-model-launch.ts"
import { movedEndTree } from "./line-changes.ts"
import { keptAtEnd } from "./line-kept-trees.ts"
import { opId } from "./session-fixtures.ts"
import {
  type TreeAction,
  TreeCoverage,
  type TreeCovered,
  type TreeModel,
} from "./session-model-tree.ts"

/** How a launch keeps its end: as tarlatan does, not at all, or moved. */
type EndKept = "kept" | "missing" | "moved"

/** The variants of the launch `after`, one per way it may keep its end. */
export const launchVariants = (
  model: TreeModel,
  action: ModelAction,
  after: Model,
): ReadonlyArray<TreeAction> =>
  Option.match(launchedIn(after), {
    onNone: () => [],
    onSome: (a) =>
      Arr.map(endsOf(a), (end) => launchVariant(model, action, after, end)),
  })

/** The launched attempt of `after`: its last. */
const launchedIn = (after: Model) => Arr.last(after.attempts)

/**
 * The ways attempt `a` may keep its end: only as tarlatan does when the
 * owner ended it; once finished, also not at all; a review also on a tree
 * the work tree moved to while it ran.
 */
const endsOf = (a: ModelAttempt): ReadonlyArray<EndKept> =>
  Option.isNone(a.outcome)
    ? ["kept"]
    : a.role === Roles.Reviewer
      ? ["kept", "missing", "moved"]
      : ["kept", "missing"]

/**
 * How many times more often a review's end is moved than kept or missing.
 * A moved review leaves the work tree on a tree unlike the known current
 * one, the only way the model reaches a retry between two known, different
 * trees (`TreeCoverage.RetryTreeDiffers`, session-model-tree-diverged.ts;
 * dogfood-23 correction finding F3). A moved end also reaches
 * `ReviewEndDiffers`; a kept or missing one still runs.
 */
const movedWeight = 4

/** The weight of a launch variant: `action`'s, a moved end's scaled up. */
const variantWeight = (action: ModelAction, end: EndKept): number =>
  end === "moved" ? action.weight * movedWeight : action.weight

/** One variant of a launch, with what it covers. */
const launchVariant = (
  model: TreeModel,
  action: ModelAction,
  after: Model,
  end: EndKept,
): TreeAction => {
  const base = endedAs(after, end)
  const expected = expectedAfterLaunch(model, base)
  return {
    name: `${action.name}, end ${end}`,
    covers: launchCovers(model, base, end, expected),
    weight: variantWeight(action, end),
    apply: () => ({ ...model, base, expected }),
  }
}

/** Whether `event` keeps attempt `id`'s end. */
const isKeptEndOf = (id: string) => (event: ProjectEvent) =>
  Schema.is(SnapshotKept)(event) &&
  Schema.is(KeptAtEnd)(event.point) &&
  event.point.opId === id

/**
 * The launch `after` with its last event, its kept end, as `end` says: as
 * appended, dropped (the end snapshot failed), or on a tree of its own
 * that the work tree then holds (the work tree changed while it ran).
 */
const endedAs = (after: Model, end: EndKept): Model =>
  Option.match(keptEndLast(after), {
    onNone: () => after,
    onSome: (n) =>
      end === "kept"
        ? after
        : end === "missing"
          ? { ...after, events: Arr.dropRight(after.events, 1) }
          : {
              ...after,
              events: Arr.append(
                Arr.dropRight(after.events, 1),
                keptAtEnd(n, movedEndTree(n)),
              ),
              worktree: movedEndTree(n),
            },
  })

/** The launched attempt of `after`, when its log ends with its kept end. */
const keptEndLast = (after: Model): Option.Option<number> =>
  Option.filter(launchedNumber(after), endsWithKeptEnd(after))

/** The number of the attempt `after` launched last. */
const launchedNumber = (after: Model) =>
  Option.map(launchedIn(after), (a) => a.n)

/** Whether the log of `after` ends with attempt n's kept end. */
const endsWithKeptEnd = (after: Model) => (n: number) =>
  Option.exists(Arr.last(after.events), isKeptEndOf(opId(n)))

/**
 * The current tree after the launch `base`: its kept end when it is a
 * usable implementation or correction, none when that end was not kept;
 * unchanged for a review, an unusable end or the owner's end.
 */
const expectedAfterLaunch = (
  model: TreeModel,
  base: Model,
): Option.Option<Revision> =>
  Option.match(
    Option.filter(
      launchedIn(base),
      (a) => a.role !== Roles.Reviewer && isUsable(a),
    ),
    {
      onNone: () => model.expected,
      onSome: (a) =>
        Option.map(keptEndIn(base.events, opId(a.n)), (kept) => kept.tree),
    },
  )

/** What a launch variant covers. */
const launchCovers = (
  model: TreeModel,
  base: Model,
  end: EndKept,
  expected: Option.Option<Revision>,
): ReadonlyArray<TreeCovered> =>
  Option.match(launchedIn(base), {
    onNone: () => [],
    onSome: (a) =>
      a.role === Roles.Reviewer
        ? reviewCovers(model, base, a)
        : editCovers(model, a, end, expected),
  })

/**
 * A usable review covers a kept end unlike the tree current before it,
 * both known (dogfood-22 review 5 F1): an unusable review, or a current
 * tree that is unknown or the same, covers nothing.
 */
export const reviewCovers = (
  model: TreeModel,
  base: Model,
  a: ModelAttempt,
): ReadonlyArray<TreeCovered> =>
  isUsable(a) &&
  Option.isSome(model.expected) &&
  Option.exists(
    keptEndIn(base.events, opId(a.n)),
    (kept) => !Option.contains(model.expected, kept.tree),
  )
    ? [TreeCoverage.ReviewEndDiffers]
    : []

/** A usable edit covers a missing end when the tree was known before it. */
const editCovers = (
  model: TreeModel,
  a: ModelAttempt,
  end: EndKept,
  expected: Option.Option<Revision>,
): ReadonlyArray<TreeCovered> =>
  end === "missing" &&
  isUsable(a) &&
  Option.isSome(model.expected) &&
  Option.isNone(expected)
    ? [TreeCoverage.MissingEnd]
    : []
