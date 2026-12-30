// dogfood-55's generator extended with settling changes (dogfood-56,
// facts 8 and 10; coordinator ruling R13, review my943vyd-qvyyy3 F2). As
// dogfood-53 builds its histories (finding-ledger-history.ts), the session
// model of the line property picks one action per choice, every record that
// holds findings holds several, the first finding of every other record is
// overruled right after its step, and a task review with findings follows
// the open batch; as dogfood-55 does (overrule-elsewhere-history.ts), an
// overrule elsewhere the command accepts is put in between steps. Unlike
// both, the steps are taken one at a time on the whole log, so the next
// step reads every settlement and overrule before it, and two actions join
// the model's (settle-elsewhere-actions.ts): a settling change where `tl
// change --settles` accepts one, and a review run again where a settlement
// or an overrule lets it run. Where findings with a settlement can be
// overruled elsewhere, an even choice picks one of them, an odd one a
// finding with none (settle-elsewhere-steps.ts). The oracle of fact 8
// (settlement-history-trees.ts) records the current tree's content and
// list each time it moves, from the generated events alone.
import { Array as Arr, Option, Schema } from "effect"
import { ChangeRecorded, FindingsRecorded } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { handoffsOf, taskReviewOp } from "./finding-ledger-history.ts"
import { openTree } from "./line-requests.ts"
import { actionGroupsOf } from "./session-model-groups.ts"
import { logged } from "./session-model-launch.ts"
import {
  initialModel,
  type Model,
  type ModelAction,
} from "./session-model-state.ts"
import {
  mixed,
  pickWeighted,
  type RunStep,
  stepSalt,
} from "./session-line-steps.ts"
import { withReviewChecked } from "./review-checked-launch.ts"
import {
  filedRecord,
  reviewsAgain,
  settleActions,
} from "./settle-elsewhere-actions.ts"
import {
  contentAfter,
  elsewhereAfter,
  overruleOf,
} from "./settle-elsewhere-steps.ts"
import type { ChangeMade, SettleStep } from "./settlement-history.ts"
import { type ContentPoint, listAt } from "./settlement-history-trees.ts"
import { record } from "./task-ruling-fixtures.ts"

/** A step of the history, with the log before it and the model's step. */
export interface ElsewhereStep extends SettleStep {
  readonly before: ReadonlyArray<ProjectEvent>
  readonly run: Option.Option<RunStep>
}

/** The weights of the settling changes and the reviews run again. */
const settleWeight = 3
const againWeight = 4

/** Whether a choice puts in an overrule elsewhere after its step. */
const overrulesElsewhere = (choice: number) => choice % 3 === 1

/** The action `choice` picks after `model`, of the model's and ours. */
const chosenAction = (
  model: Model,
  changes: number,
  choice: number,
): Option.Option<ModelAction> => {
  const handoffs = handoffsOf(model.events)
  const groups = [
    ...actionGroupsOf(model),
    {
      weight: settleWeight,
      actions: settleActions(model, handoffs, changes, choice),
    },
    { weight: againWeight, actions: reviewsAgain(model) },
  ].filter((group) => group.actions.length > 0)
  const roll = mixed(choice + Math.imul(model.events.length, stepSalt))
  return Option.flatMap(
    pickWeighted(groups, (group) => group.weight, roll),
    (group) =>
      pickWeighted(group.actions, (action) => action.weight, mixed(roll)),
  )
}

/** The open batch, then the task review with findings. */
const openedModel = logged(initialModel, [
  record(taskReviewOp, new ChangesRequested(), Option.some(["F1", "T9"])),
])

/** The history `choices` generate (see the module comment). */
export const settleElsewhereHistoryOf = (
  choices: ReadonlyArray<number>,
): ReadonlyArray<ElsewhereStep> => {
  let model = openedModel
  let content = Option.some(openTree)
  let records = 0
  const points: Array<ContentPoint> = [{ raw: content, content, list: [] }]
  const changes: Array<ChangeMade> = []
  const steps: Array<ElsewhereStep> = []
  const stepOf = (
    name: string,
    before: ReadonlyArray<ProjectEvent>,
    made: Option.Option<OpId>,
    run: Option.Option<RunStep>,
  ): ElsewhereStep => ({
    name,
    before,
    run,
    model: { base: model, expected: content, changes: changes.length },
    events: model.events,
    content,
    expected: Option.match(Arr.last(points), {
      onNone: () => [],
      onSome: (point) => point.list,
    }),
    changes: [...changes],
    made,
  })
  const insert = (name: string, events: ReadonlyArray<ProjectEvent>) => {
    if (events.length === 0) return
    const before = model.events
    model = logged(model, events)
    steps.push(stepOf(name, before, Option.none(), Option.none()))
  }
  const filed = (event: ProjectEvent) => {
    if (!Schema.is(FindingsRecorded)(event) || event.findings.length === 0)
      return event
    records += 1
    return filedRecord(event, records)
  }
  choices.forEach((choice) => {
    const action = chosenAction(model, changes.length, choice)
    if (Option.isNone(action)) return
    const before = model
    const after = action.value.apply(model)
    const appended = withReviewChecked(
      before.events,
      after.events.slice(before.events.length),
    ).map(filed)
    model = { ...after, events: [...before.events, ...appended] }
    const next = contentAfter(before, model, appended, content)
    const change = Option.fromUndefinedOr(
      appended.find(Schema.is(ChangeRecorded)),
    )
    const moved = Option.getOrNull(next) !== Option.getOrNull(content)
    Option.map(change, (made) =>
      changes.push({
        opId: made.opId,
        to: made.to,
        before: points.map((point) => point.content),
      }),
    )
    if (Option.isSome(change) || moved)
      points.push({
        raw: next,
        content: next,
        list: listAt(points, next, appended),
      })
    content = next
    const run = Option.some({ before, action, model })
    const made = Option.map(change, (each) => each.opId)
    steps.push(stepOf(action.value.name, before.events, made, run))
    appended
      .filter(Schema.is(FindingsRecorded))
      .filter((each) => each.findings.length > 0 && records % 2 === 0)
      .forEach((each) => {
        insert(`overrule of ${each.reviewOpId}`, overruleOf(each, model.events))
      })
    if (overrulesElsewhere(choice))
      insert("overrule elsewhere", elsewhereAfter(model.events, choice))
  })
  return steps
}
