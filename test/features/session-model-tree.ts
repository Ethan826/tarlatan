// The session model's current tree (dogfood-22 owner ruling 4; shared
// session record design, section 1), kept by the model itself apart from
// src/features: the model of session-model-state.ts wrapped with the tree
// it expects to be current, and its actions wrapped to say how each moves
// that tree (session-model-tree-launch.ts, session-model-tree-restore.ts).
// A launch finishing usable as an implementation or a correction makes
// its kept end current, none when its end was not kept; a review never
// moves it, whatever end it keeps; a completed retry or back-up makes its
// request's tree current; `tl change` makes its `to` current. The model
// shows the tree only in `OpenNoAttempt` and a usable `AwaitingHandoff`.
import { Option } from "effect"
import type { Revision } from "../../src/domain/ids.ts"
import { attemptN, initialModel, type Model } from "./session-model-state.ts"
import { isUsable, logged, modelState } from "./session-model-launch.ts"
import { openTree } from "./line-requests.ts"
import { changeTree, loggedChange } from "./line-changes.ts"

/** The model with the tree it expects to be current. */
export interface TreeModel {
  readonly base: Model
  /** The current tree by ruling 4, whatever the state shows. */
  readonly expected: Option.Option<Revision>
  /** The changes logged so far, which number the next one. */
  readonly changes: number
}

/** A session just opened: its kept open tree is current. */
export const initialTreeModel: TreeModel = {
  base: initialModel,
  expected: Option.some(openTree),
  changes: 0,
}

/**
 * What the current-tree property must see at least once over its fixed
 * run (the task's test table, row F7), each a step a wrong fold would get
 * wrong.
 */
export const TreeCoverage = {
  Change: "a change logged",
  ReviewEndDiffers: "a review whose kept end differs from the tree before it",
  BackUpTreeDiffers: "a back-up whose request tree differs from the tree",
  RetryTreeDiffers: "a retry whose request tree differs from the tree",
  MissingEnd: "a usable edit with no kept end after a known tree",
  RetryUnrequested: "a hand-built StepRetried with no request held",
  RetryOtherRequest: "a hand-built StepRetried answering another attempt",
  BackUpUnrequested: "a hand-built BackedUp with no request held",
  BackUpOtherRequest: "a hand-built BackedUp answering another target",
  BackUpRetryHeld: "a hand-built BackedUp while a retry is held",
  RetryBackUpHeld: "a hand-built StepRetried while a back-up is held",
  RetryAcceptedBackUpHeld:
    "a hand-built StepRetried the line accepts while a back-up is held",
} as const

/** One kind the property must cover. */
export type TreeCovered = (typeof TreeCoverage)[keyof typeof TreeCoverage]

/** One action of the tree model. */
export interface TreeAction {
  readonly name: string
  readonly covers: ReadonlyArray<TreeCovered>
  readonly weight: number
  readonly apply: (model: TreeModel) => TreeModel
}

/** Whether the model's state shows a current tree. */
export const showsTree = (model: Model): boolean => {
  const state = modelState(model)
  const usableHandoff =
    state.kind === "AwaitingHandoff" && awaitsUsable(model, state.awaited)
  return state.kind === "OpenNoAttempt" || usableHandoff
}

/** The tree the model expects the fold to show: none where none is shown. */
export const shownTree = (model: TreeModel): Option.Option<Revision> =>
  showsTree(model.base) ? model.expected : Option.none()

/**
 * `tl change` in a state that shows a known tree with no restore held:
 * the new tree is kept and the change logged from the current tree, and
 * the work tree holds it.
 */
export const changeAction = (model: TreeModel): ReadonlyArray<TreeAction> =>
  Option.match(changeableFrom(model), {
    onNone: () => [],
    onSome: (from) => [changeFrom(model.changes + 1, from)],
  })

/** The tree a change would log from: none where `tl change` is refused. */
const changeableFrom = (model: TreeModel): Option.Option<Revision> =>
  Option.isNone(model.base.held) ? shownTree(model) : Option.none()

/** Whether the awaited attempt is usable. */
const awaitsUsable = (model: Model, awaited: Option.Option<number>) => {
  const attempt = Option.flatMap(awaited, (n) => attemptN(model, n))
  return Option.exists(attempt, isUsable)
}

/** Change k from `from` to its own tree. */
const changeFrom = (k: number, from: Revision): TreeAction => ({
  name: `change ${String(k)}`,
  covers: [TreeCoverage.Change],
  weight: 1,
  apply: (model) => ({
    base: {
      ...logged(model.base, loggedChange(k, from, changeTree(k))),
      worktree: changeTree(k),
    },
    expected: Option.some(changeTree(k)),
    changes: k,
  }),
})
