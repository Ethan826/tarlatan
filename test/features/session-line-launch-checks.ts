// The session-line property's whole run: its size and seed, the generated
// choices, what the steps cover, and the checks that each step agrees with the
// model, each launch is as production writes it, and a retry restores.
import { Intended } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { expect } from "@effect/vitest"
import { Schema, Option, Array as Arr, Arbitrary } from "effect"
import { Allowed } from "../../src/features/command-rules.ts"
import { decide } from "./command-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"
import { foldSession } from "../../src/features/session.ts"
import { Clients } from "../../src/domain/clients.ts"
import { type Revision } from "../../src/domain/ids.ts"
import { keptStartIn, keptEndIn } from "./session-model-launch.ts"
import { type Model, type Covered } from "./session-model-state.ts"
import { justRetried } from "./session-model-groups.ts"
import { opId } from "./session-fixtures.ts"
import {
  type RunStep,
  agreesWithModel,
  retryRestores,
  sessionIn,
} from "./session-line-steps.ts"
import {
  backUpAllowed,
  launchChecks,
  launchCommandOf,
  appendedBy,
  retryAllowed,
  run,
} from "./session-line-step-checks.ts"

/**
 * The checks of {@link launchFaithful} for one `Intended` that `step` appended.
 */
const launchedAsProductionDoes = (step: RunStep, intent: Intended) => {
  const log = step.before.events
  const { role, round } = intent.step
  expect(
    Schema.is(Allowed)(
      decide(
        launchCommandOf(role),
        log,
        launchChecks(step.before.worktree, intent),
      ),
    ),
  ).toBe(true)
  expect(launchedTree(step.model.events, intent)).toEqual(
    Option.some(step.before.worktree),
  )
  reviewKeptReadOnly(step, intent)
  const counted = sessionIn(log).corrections
  expect(round).toBe(
    role === Roles.Implementer
      ? 0
      : role === Roles.Reviewer
        ? counted
        : counted + 1,
  )
  expect(Option.isSome(intent.waiverId)).toBe(role === Roles.Reviewer)
  expect(foldSession(log).armedWaivers[Clients.Codex]).toEqual(Option.none())
  expect(
    foldSession(eventsBefore(step.model.events, intent)).armedWaivers[
      intent.client
    ],
  ).toEqual(intent.waiverId)
}

/**
 * The tree the attempt `intent` launched kept as its start in `log`, if kept.
 */
const launchedTree = (
  log: ReadonlyArray<ProjectEvent>,
  intent: Intended,
): Option.Option<Revision> =>
  Option.map(keptStartIn(log, intent.opId), (kept) => kept.tree)

/**
 * A review is read-only (owner finding F3): when the review `intent`
 * launched finished, its kept end is the tree it started on, so a back-up
 * to it restores the tree it reviewed. Other roles are not checked.
 */
const reviewKeptReadOnly = (step: RunStep, intent: Intended) =>
  Option.match(
    Option.filter(
      keptEndIn(step.model.events, intent.opId),
      () => intent.step.role === Roles.Reviewer,
    ),
    {
      onNone: () => undefined,
      onSome: (kept) => {
        expect(Option.some(kept.tree)).toEqual(
          launchedTree(step.model.events, intent),
        )
      },
    },
  )

/** The events of `log` before `event`. */
const eventsBefore = (log: ReadonlyArray<ProjectEvent>, event: ProjectEvent) =>
  Arr.take(
    log,
    Option.getOrElse(
      Arr.findFirstIndex(log, (it) => it === event),
      () => Arr.length(log),
    ),
  )

/**
 * The model just before attempt `n` launched: the last with fewer than `n`
 * attempts.
 */
const beforeLaunch = (models: ReadonlyArray<Model>, n: number) =>
  Arr.findLast(models, (model) => Arr.length(model.attempts) < n)

/** The largest action choice the generator draws. */
const maxChoice = 1_000_000

/**
 * The fewest and the most actions in one generated sequence (the task: at most
 * 24).
 */
const minActions = 16

const maxActions = 24

/** The property's fixed run: 40 sequences from a fixed seed. */
export const runs = 40

export const seed = 20261129

/**
 * The generated sequences of choices, each picking one action the model allows.
 */
export const choicesArbitrary = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
  ),
  { minLength: minActions, maxLength: maxActions },
)

/**
 * Checks one generated sequence against the model, and C5 after each retry that
 * restored.
 */
const agreesAlong = (steps: ReadonlyArray<RunStep>) => {
  const models = Arr.map(steps, (step) => step.model)
  Arr.forEach(steps, retryAllowed)
  Arr.forEach(steps, backUpAllowed)
  Arr.forEach(steps, launchFaithful)
  Arr.forEach(models, agreesWithModel)
  Arr.forEach(models, (model, index) =>
    Option.match(justRetried(model), {
      onNone: () => undefined,
      onSome: (retriedEvent) => {
        const n = Option.getOrElse(
          Arr.findFirstIndex(
            model.attempts,
            (a) => opId(a.n) === retriedEvent.endedOpId,
          ),
          () => expect.unreachable("withdrawn attempt not in the model"),
        )
        const before = Option.getOrElse(
          beforeLaunch(Arr.take(models, index), n + 1),
          () => expect.unreachable("no model before the launch"),
        )
        retryRestores(before, model)
      },
    }),
  )
}

/** What the steps' actions cover. */
export const coveredBy = (
  steps: ReadonlyArray<RunStep>,
): ReadonlyArray<Covered> =>
  Arr.flatMap(steps, (step) =>
    Option.match(step.action, {
      onNone: () => [],
      onSome: (action) => action.covers,
    }),
  )

/** Checks one generated sequence against the model. */
export const checkedRun = (choices: ReadonlyArray<number>) => {
  agreesAlong(run(choices))
  return true
}

/** The property's input, as `it.prop` builds it from `{ choices }`. */
export const propertyInput = Arbitrary.all({ choices: choicesArbitrary })

/**
 * A generated launch is one tarlatan's commands write (owner finding F2):
 * the rules allow it in the log before it; its `Intended` records the
 * round Program decides from the corrections counted before it (0 for the
 * implementation, the count for a review, the count plus one for a
 * correction); and a Codex review, which the policy admits only with a
 * waiver, names the waiver its own batch W armed, with none armed before.
 */
const launchFaithful = (step: RunStep) => {
  Arr.forEach(Arr.filter(appendedBy(step), Schema.is(Intended)), (intent) => {
    launchedAsProductionDoes(step, intent)
  })
}
