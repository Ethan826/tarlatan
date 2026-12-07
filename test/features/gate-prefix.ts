// The standing gate at every event prefix inside one generated step, and
// what a step covers (dogfood-23 owner ruling 2; correction finding F7).
// A step may append several events, and a check only after the whole batch
// would let a later event mask a wrong one: a fold that seated a gate on
// its `Intended` would be put right by its `Finished`. Each prefix that
// ends inside a step's batch is judged against the model's reference, not
// the fold: the reference before the step until the step's one event that
// can move the gate (a `Finished`, a `BackedUp`, a `StepRetried` or a
// `FindingOverruled`), the reference after the step from it on.
import { expect } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  BackedUp,
  FindingOverruled,
  Finished,
  StepRetried,
} from "../../src/domain/events.ts"
import { Crashed } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  finishedUsable,
  type GateAttempt,
  type GateModel,
  passes,
  referenceGate,
} from "./gate-model.ts"
import { opId } from "./session-fixtures.ts"

/** What the generated run must cover at least once. */
export const Covered = {
  ClaudePass: "a gate followed by a passing Claude review",
  Correction: "a gate followed by a correction",
  BackUpPast: "a back-up past a gate",
  CrashAfter: "a crashed review after a gate",
} as const

/** The fold's standing gate for `events`. */
export const foldedGateOf = (events: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(
    openSessionOf(foldSession(events).state),
    (session) => session.standingGate,
  )

/** The reference's standing gate of `model`, as an op id. */
export const referenceOpId = (model: GateModel) =>
  Option.map(referenceGate(model), opId)

/** Whether `event` is one that can move the standing gate. */
const movesGate = Schema.is(
  Schema.Union([Finished, BackedUp, StepRetried, FindingOverruled]),
)

/**
 * Checks the fold at every prefix of the events the step from `before` to
 * `after` appended but the whole batch, which the check after the step
 * covers; `names` are the steps so far, for the failure message.
 */
export const prefixesJudged = (
  before: GateModel,
  after: GateModel,
  names: ReadonlyArray<string>,
) => {
  const kept = Arr.length(before.events)
  const appended = Arr.drop(after.events, kept)
  const moving = Arr.findFirstIndex(appended, movesGate)
  for (let length = 1; length < Arr.length(appended); length += 1) {
    const moved = Option.exists(moving, (at) => at < length)
    const gate = moved ? referenceOpId(after) : referenceOpId(before)
    const prefix = Arr.take(after.events, kept + length)
    expect({ names, length, gate: foldedGateOf(prefix) }).toEqual({
      names,
      length,
      gate,
    })
  }
}

/** What a new attempt after a standing gate covers. */
const newAttemptCovers = (last: GateAttempt): ReadonlyArray<string> => [
  ...(Option.exists(last.by, (by) => by.client === Clients.Claude) &&
  passes(last)
    ? [Covered.ClaudePass]
    : []),
  ...(last.role === Roles.Corrector && finishedUsable(last)
    ? [Covered.Correction]
    : []),
  ...(last.role === Roles.Reviewer &&
  Option.exists(last.outcome, Schema.is(Crashed))
    ? [Covered.CrashAfter]
    : []),
]

/**
 * What one step, named `name`, covers from the model before and after it:
 * nothing unless a gate stood before it.
 */
export const coveredBy = (
  before: GateModel,
  after: GateModel,
  name: string,
): ReadonlyArray<string> => {
  if (Option.isNone(referenceGate(before))) return []
  const last = Arr.last(after.attempts)
  const added = Arr.length(after.attempts) > Arr.length(before.attempts)
  const pastGate =
    name.startsWith("back-up") && Option.isNone(referenceGate(after))
  const attempted = added
    ? Option.match(last, { onNone: () => [], onSome: newAttemptCovers })
    : []
  return [...attempted, ...(pastGate ? [Covered.BackUpPast] : [])]
}
