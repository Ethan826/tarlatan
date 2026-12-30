// The histories of the change lists' property (dogfood-56, facts 8 and
// 10): the current-tree model's runs (session-model-tree-run.ts), with
// launches in every way they keep their end, retries, back-ups, restores
// still held, unusable attempts, ends the owner attested and hand-built
// completions, extended in three ways. A change may also return the work
// tree to the content an earlier point had (an undoing edit). Each review
// is handed the content the session's tree has when it launches, so a
// review can cover a change: the review tree the model names is renamed to
// that content through the whole log. After a change, a `FindingSettled`
// of the latest finding a review recorded may follow, in the same batch,
// unless the change returns to the tree that review was handed, and only
// when the change changes the path the finding names, so ruling 7 would
// accept it (settlement-history-paths.ts; review my7pzfyl-g3mm42 F2).
// The oracle (settlement-history-trees.ts) keeps the content of the
// current tree apart from the worktree's, and records a point only when
// the current tree moves, by the model's own tree.
import { Array as Arr, Option, Schema } from "effect"
import { ChangeRecorded } from "../../src/domain/events.ts"
import type { OpId, Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { loggedChange } from "./line-changes.ts"
import { openTree } from "./line-requests.ts"
import { mixed, pickWeighted, stepSalt } from "./session-line-steps.ts"
import { logged } from "./session-model-launch.ts"
import {
  changeAction,
  initialTreeModel,
  type TreeAction,
  type TreeModel,
} from "./session-model-tree.ts"
import { treeGroupsOf } from "./session-model-tree-run.ts"
import { filed, settledAfter } from "./settlement-history-paths.ts"
import {
  type ContentPoint,
  handOver,
  listAt,
  renamed,
} from "./settlement-history-trees.ts"

/** A change made: its op, its `to`, and the contents current before it. */
export interface ChangeMade {
  readonly opId: OpId
  readonly to: Revision
  readonly before: ReadonlyArray<Option.Option<Revision>>
}

/**
 * One step: its name, the model and the log after it, the content of the
 * current tree, the oracle's list, the changes made so far and the one
 * this step made.
 */
export interface SettleStep {
  readonly name: string
  readonly model: TreeModel
  readonly events: ReadonlyArray<ProjectEvent>
  readonly content: Option.Option<Revision>
  readonly expected: ReadonlyArray<OpId>
  readonly changes: ReadonlyArray<ChangeMade>
  readonly made: Option.Option<OpId>
}

/** A generated history: its steps, and its log. */
export interface SettleHistory {
  readonly steps: ReadonlyArray<SettleStep>
  readonly events: ReadonlyArray<ProjectEvent>
}

/** The weight of the undoing edits beside the model's groups. */
const undoWeight = 3

/** The history `choices` generate (see the module comment). */
export const settlementHistoryOf = (
  choices: ReadonlyArray<number>,
): SettleHistory => {
  let model = initialTreeModel
  const log: Array<ProjectEvent> = [...model.base.events]
  const points: Array<ContentPoint> = [
    { raw: Option.some(openTree), content: Option.some(openTree), list: [] },
  ]
  const handed = new Map<string, Revision>()
  const changes: Array<ChangeMade> = []
  const steps: Array<SettleStep> = []
  const contentOf = (raw: Option.Option<Revision>) =>
    Option.map(raw, (tree) => handed.get(tree) ?? tree)
  choices.forEach((choice) => {
    const action = chosen(model, points, contentOf, choice)
    if (Option.isNone(action)) return
    const before = model
    model = action.value.apply(model)
    const appended = model.base.events.slice(before.base.events.length)
    handOver(appended, handed, contentOf(before.expected))
    const mapped = appended.map(renamed(handed)).map(filed(choice))
    log.push(...mapped)
    const change = Arr.findFirst(mapped, Schema.is(ChangeRecorded))
    const sameTree =
      Option.getOrNull(before.expected) === Option.getOrNull(model.expected)
    if (Option.isSome(change) || !sameTree) {
      const content = contentOf(model.expected)
      Option.map(change, (made) =>
        changes.push({
          opId: made.opId,
          to: made.to,
          before: points.map((point) => point.content),
        }),
      )
      points.push({
        raw: model.expected,
        content,
        list: listAt(points, content, mapped),
      })
    }
    Option.map(change, (made) =>
      choice % 2 === 0 ? log.push(...settledAfter(log, made)) : 0,
    )
    steps.push({
      name: action.value.name,
      model,
      events: [...log],
      content: contentOf(model.expected),
      expected: Option.match(Arr.last(points), {
        onNone: () => [],
        onSome: (point) => point.list,
      }),
      changes: [...changes],
      made: Option.map(change, (made) => made.opId),
    })
  })
  return { steps, events: log }
}

/**
 * The action `choice` picks: one of the model's groups, or an undoing
 * edit back to an earlier point's content, where `tl change` may run.
 */
const chosen = (
  model: TreeModel,
  points: ReadonlyArray<ContentPoint>,
  contentOf: (raw: Option.Option<Revision>) => Option.Option<Revision>,
  choice: number,
): Option.Option<TreeAction> => {
  const groups = [
    ...treeGroupsOf(model),
    { weight: undoWeight, actions: undoings(model, points, contentOf) },
  ].filter((group) => group.actions.length > 0)
  const roll = mixed(choice + Math.imul(model.base.events.length, stepSalt))
  return Option.flatMap(
    pickWeighted(groups, (group) => group.weight, roll),
    (group) =>
      pickWeighted(group.actions, (action) => action.weight, mixed(roll)),
  )
}

/**
 * The undoing edits allowed in `model`: where `tl change` may run, one
 * back to each earlier point's tree whose content is not the current one.
 */
const undoings = (
  model: TreeModel,
  points: ReadonlyArray<ContentPoint>,
  contentOf: (raw: Option.Option<Revision>) => Option.Option<Revision>,
): ReadonlyArray<TreeAction> => {
  if (changeAction(model).length === 0) return []
  const current = Option.getOrNull(contentOf(model.expected))
  const raws = Arr.dedupe(Arr.getSomes(points.map((point) => point.raw)))
  return raws
    .filter((raw) => Option.getOrNull(contentOf(Option.some(raw))) !== current)
    .map(undoTo)
}

/** A change from the model's tree back to `raw`. */
const undoTo = (raw: Revision): TreeAction => ({
  name: `undo to ${raw}`,
  covers: [],
  weight: 1,
  apply: (current) => {
    const k = current.changes + 1
    const from = Option.getOrElse(current.expected, () => raw)
    return {
      base: {
        ...logged(current.base, loggedChange(k, from, raw)),
        worktree: raw,
      },
      expected: Option.some(raw),
      changes: k,
    }
  },
})
