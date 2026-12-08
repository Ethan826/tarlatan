// The check gate's property run (design section 8.2; dogfood-27 ruling 1):
// the standing gate's model (gate-model.ts, gate-step-groups.ts) walks
// implements, reviews of both clients and scopes with every ending,
// corrections, overrules, changes, back-ups and retries; between its steps
// the run inserts checks of every outcome and waivers, of the current tree
// or another, by this session or another. At every step's boundary the
// rules judge `review` and `close --finished` with `checks` configured and
// without, and a reference written here (P2) says whether a completed
// check or a waiver of the open session stands on the current tree.
import { expect } from "@effect/vitest"
import { Arbitrary, Array as Arr, Option, Schema } from "effect"
import {
  type CheckOutcome,
  CheckNotRunReasons,
  Failed,
  NotRun,
  Passed,
} from "../../src/domain/check-endings.ts"
import {
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import type { SessionState } from "../../src/domain/session-state.ts"
import {
  gateGroupsOf,
  gateInitial,
  type GateStepChoice,
} from "./gate-step-groups.ts"
import type { GateModel } from "./gate-model.ts"
import { changeTree } from "./line-changes.ts"
import { sessionId, treeA } from "./session-fixtures.ts"
import { otherSession } from "./check-gate-fixtures.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"

/** One check event the run inserts: after which boundary, of what. */
export interface CheckInsert {
  readonly after: number
  readonly tree: number
  readonly kind: number
}

/** One boundary of a run: the events so far and the step that led there. */
export interface Boundary {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly step: string
  readonly inserted: ReadonlyArray<number>
}

/** The property's fixed run: as many runs as the standing gate's. */
export const checkRuns = 400

/** The seed of the fixed run. */
export const checkSeed = 20261208

/** The kinds of inserted check events, by index. */
export const insertKinds = [
  "Passed",
  "Failed",
  "NotRun",
  "no end",
  "waiver",
  "their Passed",
  "their waiver",
] as const

/** The largest step choice; a choice picks a group, then a step. */
const maxChoice = 1_000_000

/** The steps a run takes after its opening, at most. */
const stepsPerRun = 12

/** The restoring opening: a change, then a back-up to the implement. */
const restoreOpening = ["change", "back-up 1"]

/** The outcomes of the first three kinds, in their order. */
const outcomes: ReadonlyArray<CheckOutcome> = [
  new Passed(),
  new Failed(),
  new NotRun({ reason: CheckNotRunReasons.SetupFailed }),
]

/** The outcome each kind ends with; none for no end and the waivers. */
const outcomeOf = (kind: number): Option.Option<CheckOutcome> =>
  kind === 5 ? Option.some(new Passed()) : Arr.get(outcomes, kind)

/** The end of check `opId` with an outcome. */
const endedWith = (opId: OpId) => (outcome: CheckOutcome) =>
  new CheckEnded({ opId, outcome })

/** The check events of insert `insert`, numbered `n`, on `tree`. */
const insertedEvents = (
  insert: CheckInsert,
  n: number,
  tree: Revision,
): ReadonlyArray<ProjectEvent> => {
  const opId = OpId.make(`ck-${String(n)}`)
  const owner = insert.kind >= 5 ? otherSession : sessionId
  return insert.kind === 4 || insert.kind === 6
    ? [new CheckWaived({ sessionId: owner, opId, tree, note: "down" })]
    : [
        new CheckIntended({
          sessionId: owner,
          opId,
          tree,
          setup: Option.none(),
          commands: [
            {
              name: "test",
              argv: ["true"],
              timeoutSeconds: 5,
              stopOnFailure: false,
            },
          ],
          again: false,
        }),
        ...Option.toArray(Option.map(outcomeOf(insert.kind), endedWith(opId))),
      ]
}

/** The current tree the fold gives in `state`, none when it gives none. */
export const currentTreeIn = (state: SessionState): Option.Option<Revision> =>
  Option.flatMap(openSessionOf(state), (open) => open.currentTree)

/** The tree an insert names: the current one, tree A or a change's. */
const insertTree = (insert: CheckInsert, state: SessionState): Revision => {
  const current = Option.getOrElse(currentTreeIn(state), () => treeA)
  const trees = [current, treeA, changeTree(1)]
  return Option.getOrElse(Arr.get(trees, insert.tree), () => treeA)
}

/** The step `choice` picks in `model`, by remainder; none when none. */
const stepPicked = (
  model: GateModel,
  choice: number,
): Option.Option<GateStepChoice> => {
  const groups = gateGroupsOf(model)
  const count = Math.max(1, groups.length)
  return Option.flatMap(Arr.get(groups, choice % count), (group) =>
    Arr.get(group, Math.floor(choice / count) % Math.max(1, group.length)),
  )
}

/** The step named `name` that `model` allows, if any. */
const stepNamed = (model: GateModel, name: string) =>
  Arr.findFirst(gateGroupsOf(model).flat(), (step) => step.name === name)

/** Picks a run's next step from the model. */
type Picker = (model: GateModel) => Option.Option<GateStepChoice>

/** The picker of the step named `name`. */
const namedPicker =
  (name: string): Picker =>
  (model) =>
    stepNamed(model, name)

/** The picker of the step `choice` picks. */
const choicePicker =
  (choice: number): Picker =>
  (model) =>
    stepPicked(model, choice)

/**
 * The boundaries of one run: the initial model, then each step the
 * opening names and the choices pick, each followed by the check events
 * inserted after it, in the order given.
 */
export const checkRun = (
  restoring: boolean,
  choices: ReadonlyArray<number>,
  inserts: ReadonlyArray<CheckInsert>,
): ReadonlyArray<Boundary> => {
  const picks: ReadonlyArray<Picker> = [
    ...(restoring ? restoreOpening : []).map(namedPicker),
    ...choices.map(choicePicker),
  ]
  const boundaries: Array<Boundary> = []
  let model = gateInitial
  let events: ReadonlyArray<ProjectEvent> = gateInitial.events
  let step = "initial"
  let numbered = 0
  for (let at = 0; at <= picks.length; at += 1) {
    const here = inserts.filter((insert) => insert.after === at)
    const state = foldSession(events).state
    const added = here.flatMap((insert) => {
      numbered += 1
      return insertedEvents(insert, numbered, insertTree(insert, state))
    })
    events = [...events, ...added]
    boundaries.push({ events, step, inserted: here.map((i) => i.kind) })
    const pick = picks[at]
    if (pick === undefined) break
    const chosen = pick(model)
    if (Option.isNone(chosen)) break
    const after = chosen.value.apply(model)
    events = [...events, ...after.events.slice(model.events.length)]
    model = after
    step = chosen.value.name
  }
  return boundaries
}

/** The property's generated choices. */
export const checkChoices = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
  ),
  { minLength: 1, maxLength: stepsPerRun },
)

/** The property's generated inserts. */
export const checkInserts = Arbitrary.array(
  Arbitrary.all({
    after: Arbitrary.schema(
      Schema.Int.check(
        Schema.isBetween({ minimum: 0, maximum: stepsPerRun + 2 }),
      ),
    ),
    tree: Arbitrary.schema(
      Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 })),
    ),
    kind: Arbitrary.schema(
      Schema.Int.check(
        Schema.isBetween({ minimum: 0, maximum: insertKinds.length - 1 }),
      ),
    ),
  }),
  { maxLength: 8 },
)

/** Whether the run takes the restoring opening. */
export const checkRestoring = Arbitrary.schema(Schema.Boolean)

/** The client every judged command is presumed to launch. */
export const judgedClient = Clients.Codex

/** Asserts the run's first boundaries took the restoring opening's steps. */
export const openedAsNamed = (
  restoring: boolean,
  boundaries: ReadonlyArray<Boundary>,
) => {
  const opened = boundaries.slice(1, 1 + restoreOpening.length)
  const names = opened.map((boundary) => boundary.step)
  expect(names).toEqual(restoring ? restoreOpening : names)
}
