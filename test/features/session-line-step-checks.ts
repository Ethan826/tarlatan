// Checks of one step of the session-line property: the steps a choice sequence
// runs, whether a retry or a back-up is allowed, and the launch's checks.
import {
  type Model,
  type ModelAction,
  initialModel,
} from "./session-model-state.ts"
import { actionGroupsOf } from "./session-model-groups.ts"
import { keptStartIn, keptForTarget } from "./session-model-launch.ts"
import { Option, Array as Arr } from "effect"
import { expect } from "@effect/vitest"
import { good, decide, ok, observed } from "./command-fixtures.ts"
import { lineIn } from "./command-back-up-fixtures.ts"
import { opId } from "./session-fixtures.ts"
import { Implement, Review, Correct } from "../../src/domain/session.ts"
import { Retry, BackUp } from "../../src/domain/session-commands.ts"
import { backUpKept, keptSnapshotsIn } from "../../src/features/kept-trees.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { type Revision } from "../../src/domain/ids.ts"
import { Intended } from "../../src/domain/events.ts"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import {
  type RunStep,
  mixed,
  pickWeighted,
  sessionIn,
  stepSalt,
} from "./session-line-steps.ts"

/**
 * The action `choice` picks in `model`: the choice, salted with the length
 * of the log so far, is hashed into a roll that picks a group by weight,
 * and the hash of that roll picks an action of the group by weight.
 */
const chosen = (model: Model, choice: number): Option.Option<ModelAction> => {
  const roll = mixed(choice + Math.imul(Arr.length(model.events), stepSalt))
  return Option.flatMap(
    pickWeighted(actionGroupsOf(model), (it) => it.weight, roll),
    (picked) =>
      pickWeighted(picked.actions, (action) => action.weight, mixed(roll)),
  )
}

/** The step from `previous`'s model that `choice` picks. */
const stepFrom = (previous: RunStep, choice: number): RunStep => {
  const before = previous.model
  const action = chosen(before, choice)
  return {
    before,
    action,
    model: Option.match(action, {
      onNone: () => before,
      onSome: (picked) => picked.apply(before),
    }),
  }
}

/**
 * The steps after each choice, starting from the open session; each choice
 * picks among the model's actions.
 */
export const run = (choices: ReadonlyArray<number>): ReadonlyArray<RunStep> =>
  Arr.scan(
    choices,
    { before: initialModel, action: Option.none(), model: initialModel },
    stepFrom,
  )

/**
 * A generated retry is one the command can append (task review finding
 * F2): the rules allow `retry` in the log before it, given the attempt's
 * `SnapshotKept(KeptAtStart)` read from that log, so a sequence the
 * command would refuse with `NoKeptStart` fails here.
 */
export const retryAllowed = (step: RunStep) =>
  Option.match(
    Option.flatMap(step.action, (action) => action.retried),
    {
      onNone: () => undefined,
      onSome: (n) => {
        const checks = {
          ...good,
          keptStart: keptStartIn(step.before.events, opId(n)),
        }
        expect(decide(new Retry(), step.before.events, checks)).toEqual(ok)
      },
    },
  )

/**
 * A generated back-up is one the command can append (dogfood-8c task,
 * "Tests"): the rules allow `back-up` with its target and keep-count in
 * the log before it, given the kept tree read from that log by the model
 * (`keptForTarget`), so rules whose targets differ from the line's fail
 * here; and Features' own lookup of that tree, which Program passes to the
 * rules, finds the same snapshot. A rerun of a held back-up is checked the
 * same way.
 */
export const backUpAllowed = (step: RunStep) =>
  Option.match(
    Option.flatMap(step.action, (action) => action.backedUp),
    {
      onNone: () => undefined,
      onSome: (request) => {
        const log = step.before.events
        const kept = keptForTarget(step.before, request.target)
        const command = new BackUp({
          target: request.target,
          keepCount: request.keepCount,
        })
        const checks = {
          ...good,
          keptTarget: kept,
          snapshot: observed(step.before.worktree),
        }
        expect(decide(command, log, checks)).toEqual(ok)
        expect(
          backUpKept(
            sessionIn(log),
            lineIn(log),
            request.target,
            keptSnapshotsIn(log),
          ),
        ).toEqual(kept)
      },
    },
  )

/** The command that launches `role`. */
export const launchCommandOf = (role: Role) =>
  role === Roles.Implementer
    ? new Implement()
    : role === Roles.Reviewer
      ? new Review()
      : new Correct()

/** The events `step`'s action appended. */
export const appendedBy = (step: RunStep) =>
  Arr.drop(step.model.events, Arr.length(step.before.events))

/**
 * The checks a launch on `worktree` passes, as Program observes them:
 * every prerequisite met, the launched provider, and a snapshot of the
 * model's work tree that passes the raw checks. The snapshot is the work
 * tree's, not the reviewed tree (owner finding F3), so a correction after
 * a back-up to a review whose kept end differs from the tree it reviewed
 * is refused with `TreeChanged` and fails here; the work tree is also the
 * session's current tree, so a launch the fold judges as drift fails here
 * too (dogfood-22).
 */
export const launchChecks = (
  worktree: Revision,
  intent: Intended,
): CommandChecks => ({
  ...good,
  provider: intent.client,
  snapshot: observed(worktree),
})
