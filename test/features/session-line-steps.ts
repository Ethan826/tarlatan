// Steps of the session-line property: the line, state and awaited review the
// log gives, the comparison with the model after each action, the `RunStep`
// record, and the seeded weighted choice of an action.
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { type SessionLine } from "../../src/features/session-line-model.ts"
import {
  currentLine,
  supersededAttempts,
  correctionsCounted,
} from "../../src/features/session-line-walk.ts"
import { backUpTargets } from "../../src/features/session-line-targets.ts"
import { Option, Schema, Match, Array as Arr } from "effect"
import { expect } from "@effect/vitest"
import {
  type OpenSession,
  type SessionState,
  AwaitingHandoff,
  Rejected,
} from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { opId } from "./session-fixtures.ts"
import { type Model, type ModelAction } from "./session-model-state.ts"
import {
  modelCurrent,
  modelSuperseded,
  modelWithdrawn,
  modelTargets,
  modelState,
} from "./session-model-launch.ts"
import { type OpId } from "../../src/domain/ids.ts"

/** The open session's line; the test fails when none is open. */
export const lineIn = (log: ReadonlyArray<ProjectEvent>): SessionLine =>
  Option.getOrElse(lineOf(log), () => expect.unreachable("no open line"))

/** The open session's facts; the test fails when none is open. */
export const sessionIn = (log: ReadonlyArray<ProjectEvent>): OpenSession =>
  Option.getOrElse(openSessionOf(foldSession(log).state), () =>
    expect.unreachable("no open session"),
  )

/** The state the log folds to. */
export const stateIn = (log: ReadonlyArray<ProjectEvent>): SessionState =>
  foldSession(log).state

/** The attempt the state awaits, if it awaits one. */
export const awaitedIn = (state: SessionState) =>
  Schema.is(AwaitingHandoff)(state) ? Option.some(state.opId) : Option.none()

/** The attempt the state rejected, if it is `Rejected`. */
export const rejectedIn = (state: SessionState) =>
  Schema.is(Rejected)(state) ? Option.some(state.fromOpId) : Option.none()

/**
 * The state's kind, as the model names it, or the tag of a state the model
 * never reaches.
 */
const kindOf = (state: SessionState): string =>
  Match.valueTags(state, {
    NoSession: () => "NoSession",
    SessionEnded: () => "SessionEnded",
    OpenNoAttempt: () => "OpenNoAttempt",
    AttemptIncomplete: () => "AttemptIncomplete",
    Interrupted: () => "Interrupted",
    AwaitingHandoff: () => "AwaitingHandoff",
    Rejected: () => "Rejected",
  })

/** The opIds of model attempt numbers. */
const ops = (ns: ReadonlyArray<number>) => Arr.map(ns, opId)

/** Compares the line and the fold of the model's log with the model. */
export const agreesWithModel = (model: Model) => {
  const line = lineIn(model.events)
  const state = stateIn(model.events)
  const session = sessionIn(model.events)
  expect(Arr.map(line.attempts, (a) => [a.opId, a.parent])).toEqual(
    Arr.map(model.attempts, (a) => [opId(a.n), Option.map(a.parent, opId)]),
  )
  expect(line.position).toEqual(Option.map(model.position, opId))
  expect(currentLine(line)).toEqual(ops(modelCurrent(model)))
  expect(supersededAttempts(line)).toEqual(ops(modelSuperseded(model)))
  expect(line.withdrawn).toEqual(ops(modelWithdrawn(model)))
  expect(correctionsCounted(line)).toBe(Arr.length(model.counted))
  expect(session.corrections).toBe(Arr.length(model.counted))
  expect(session.reviewedTree).toEqual(model.reviewed)
  expect(backUpTargets(line)).toEqual(modelTargets(model))
  expect(session.backUpTargets).toEqual(modelTargets(model))
  const expected = modelState(model)
  expect(kindOf(state)).toBe(expected.kind)
  expect(awaitedIn(state)).toEqual(Option.map(expected.awaited, opId))
  expect(session.heldRestore).toEqual(model.held)
}

/**
 * Claim C5 without the model: after a `StepRetried`, the state equals the
 * state just before the withdrawn attempt's batch I, apart from the
 * reviewed tree and the armed waivers, with the withdrawn attempts left
 * out of both.
 */
export const retryRestores = (before: Model, after: Model) => {
  const withdrawn = lineIn(after.events).withdrawn
  expect(comparable(stateIn(after.events), withdrawn, true)).toEqual(
    comparable(stateIn(before.events), withdrawn, true),
  )
}

/**
 * A state as C5 compares it: its kind, the attempt it awaits or rejected,
 * and the session's facts with the `withdrawn` attempts left out, and the
 * reviewed tree too when `withoutTree`.
 */
export const comparable = (
  state: SessionState,
  withdrawn: ReadonlyArray<OpId>,
  withoutTree: boolean,
) => ({
  kind: kindOf(state),
  awaited: awaitedIn(state),
  rejected: rejectedIn(state),
  session: Option.map(openSessionOf(state), (session) => ({
    ...session,
    attempts: Arr.filter(
      session.attempts,
      (a) => !Arr.contains(withdrawn, a.intent.opId),
    ),
    reviewedTree: withoutTree ? Option.none() : session.reviewedTree,
  })),
})

/**
 * One step of a run: the model before it, the action the choice picked
 * (none for the open, or when the state allows nothing) and the model
 * after it.
 */
export interface RunStep {
  readonly before: Model
  readonly action: Option.Option<ModelAction>
  readonly model: Model
}

/** The shifts and multipliers of the "lowbias32" 32-bit integer mixer. */
const mixShiftHigh = 16

const mixShiftLow = 15

const mixFirst = 0x7feb352d

const mixSecond = 0x846ca68b

/**
 * The odd constant that sets each step's salt apart (2^32 over the golden
 * ratio).
 */
export const stepSalt = 0x9e3779b9

/**
 * A 32-bit hash of `value`, so that the rolls spread over the weights
 * whatever the generator draws: a biased run draws small or repeated
 * integers (task review finding F1), which taken as they are would pick
 * the first actions again and again.
 */
export const mixed = (value: number): number => {
  const first = Math.imul(value ^ (value >>> mixShiftHigh), mixFirst)
  const second = Math.imul(first ^ (first >>> mixShiftLow), mixSecond)
  return (second ^ (second >>> mixShiftHigh)) >>> 0
}

/**
 * The item `roll` lands on when the items take up `weightOf` each, in order;
 * none when they weigh nothing.
 */
export const pickWeighted = <A>(
  items: ReadonlyArray<A>,
  weightOf: (item: A) => number,
  roll: number,
): Option.Option<A> => {
  const bounds = Arr.drop(
    Arr.scan(items, 0, (total, item) => total + weightOf(item)),
    1,
  )
  const total = Option.getOrElse(Arr.last(bounds), () => 0)
  return total === 0
    ? Option.none()
    : Option.flatMap(
        Arr.findFirstIndex(bounds, (bound) => roll % total < bound),
        (index) => Arr.get(items, index),
      )
}
