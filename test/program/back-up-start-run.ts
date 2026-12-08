// The run of C9's property (dogfood-25 owner ruling 4): the step each
// generated choice picks on the model of back-up-start-model.ts, the
// check after every step that Features' `backUpKept`, Program's
// `keptTargetOf` (which `next` reads) and status's `noKeptBackUpTree` all
// give the model's restored tree for every back-up target, and what a run
// covers. A choice picks a step the model's state allows: a launch, which
// may leave its start or its end unkept, a change, a back-up to a target
// (held one time in four, on a flag chosen apart from the target, and then,
// after building one when there is none, to the target whose recorded tree
// differs from a fresh lookup; corrections F14 and R4(2),
// back-up-start-witness.ts), or the rerun of a held back-up, which alone may
// follow one. The model's rerun appends the result itself; Program's rerun
// of a held request is tested over a real repository in
// back-up-attempt-start.test.ts.
import { expect } from "@effect/vitest"
import { Arbitrary, Array as Arr, Option, Schema } from "effect"
import {
  backUpKept,
  keptSnapshotsIn,
  targetsWithoutKeptTree,
} from "../../src/features/kept-trees.ts"
import { currentTreeOf } from "../../src/features/session-current-tree.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { keptTargetOf } from "../../src/program/back-up.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { BackUpTarget } from "../../src/domain/session-commands.ts"
import {
  atPosition,
  isLastParent,
  ownTree,
  restoredBy,
  runStart,
  runTargets,
  type RunModel,
} from "./back-up-start-model.ts"
import {
  backedUpTo,
  changedOnce,
  completed,
  type Keeps,
  launched,
  reviewedTwice,
} from "./back-up-start-steps.ts"
import {
  backUpCovers,
  StartCoverage,
  unkeptCovers,
} from "./back-up-start-coverage.ts"
import {
  differingTarget,
  launchesOf,
  witnessed,
} from "./back-up-start-witness.ts"

/** The property's fixed run. */
export const startRuns = 300

export const startSeed = 20261208

/** The most steps a run takes. */
const stepsPerRun = 16

/** The largest choice. */
const maxChoice = 1_000_000

/** What a run must cover; see back-up-start-coverage.ts. */
export { StartCoverage }

/** The property's input. */
export const startChoices = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
  ),
  { minLength: 1, maxLength: stepsPerRun },
)

/**
 * What a launch picked by `rest` keeps: its start dropped one time in
 * five and an editing attempt's end one time in seven, each independent
 * of the outcome `rest` picks (one time in four rate-limited), so a
 * usable target's own tree is sometimes missing and `noKeptBackUpTree`
 * must list it.
 */
const keepsOf = (rest: number): Keeps => ({
  start: rest % 5 !== 0,
  end: rest % 7 !== 3,
})

/** One step: what it covers and the model after it. */
interface Stepped {
  readonly covers: ReadonlyArray<string>
  readonly model: RunModel
}

/**
 * The stride that sets the held flag apart from the target (correction
 * F14): the target is `choice` modulo the number of targets, the flag is
 * read from `choice` divided by this prime, so neither decides the other.
 */
const heldStride = 97

/**
 * A back-up to the target `choice` picks, when its tree was kept; held one
 * time in four, on a flag chosen apart from the target (correction F14). A
 * held back-up first builds the witness when the model has none (a change
 * and a launch from the position; `witnessed`, correction R4(2)), then goes
 * to the target whose recorded tree differs from a fresh lookup (the last
 * attempt's parent, its own tree kept and unlike the attempt's start)
 * whenever there is one, so the callers' check meets that request;
 * otherwise to the target `choice` picks.
 */
const backUpStep = (start: RunModel, choice: number): Stepped => {
  const held = Math.floor(choice / heldStride) % 4 === 0
  const model = held ? witnessed(start) : start
  const targets = runTargets(model)
  const picked = Arr.get(targets, choice % Arr.length(targets))
  const target = held
    ? Option.orElse(differingTarget(model), () => picked)
    : picked
  return Option.match(
    Option.flatMap(target, (chosen) =>
      Option.map(restoredBy(model, chosen), (tree) => ({ chosen, tree })),
    ),
    {
      onNone: () => ({ covers: [], model }),
      onSome: ({ chosen, tree }) => ({
        covers: backUpCovers(model, chosen),
        model: backedUpTo(
          model,
          chosen,
          requestedTree(model, chosen, tree, held),
          held,
        ),
      }),
    },
  )
}

/**
 * The tree a back-up's request records (dogfood-26 ruling 9): the tree a
 * fresh lookup gives, except that a held request to the last attempt's
 * parent records the parent's own tree, kept and unlike the attempt's
 * start, as a build from before dogfood-25 recorded it. A rerun restores
 * the recorded tree, so a held request's tree then differs from a fresh
 * lookup, which the callers' check must see.
 */
const requestedTree = (
  model: RunModel,
  target: BackUpTarget,
  fresh: Revision,
  held: boolean,
): Revision =>
  held && isLastParent(model, target)
    ? Option.getOrElse(ownTree(model, target), () => fresh)
    : fresh

/** The step `choice` picks in `model`. */
export const stepOf = (model: RunModel, choice: number): Stepped => {
  const rest = Math.floor(choice / 7)
  if (Option.isSome(model.held))
    return {
      covers: [StartCoverage.Rerun],
      model: completed(model, model.held.value),
    }
  const launches = launchesOf(model)
  const usable = Option.match(atPosition(model), {
    onNone: () => true,
    onSome: (attempt) => attempt.usable,
  })
  const kind = choice % 7
  const role = Arr.get(launches, kind % Math.max(1, Arr.length(launches)))
  if (kind < 4 && Option.isSome(role))
    return {
      covers: [],
      model: launched(model, role.value, rest, keepsOf(rest)),
    }
  if (kind === 4 && usable) return { covers: [], model: changedOnce(model) }
  return backUpStep(model, rest)
}

/**
 * Checks `model`: the session's targets are the model's, and for each the
 * tree `backUpKept`, `keptTargetOf` and `noKeptBackUpTree` give is the
 * model's restored tree; where the current tree is defined, it is the
 * model's.
 */
export const checked = (model: RunModel) => {
  const { state } = foldSession(model.events)
  const session = Option.getOrElse(openSessionOf(state), () =>
    expect.unreachable("no session open"),
  )
  const line = Option.getOrElse(lineOf(model.events), () =>
    expect.unreachable("no line"),
  )
  const kept = keptSnapshotsIn(model.events)
  expect(session.backUpTargets).toEqual(runTargets(model))
  Arr.forEach(session.backUpTargets, (target) => {
    const expected = restoredBy(model, target)
    const tree = (found: Option.Option<{ readonly tree: string }>) =>
      Option.map(found, (snapshot) => snapshot.tree)
    expect(tree(backUpKept(session, line, target, kept))).toEqual(expected)
    expect(tree(keptTargetOf(model.events, state, target))).toEqual(expected)
  })
  expect(targetsWithoutKeptTree(session, line, kept)).toEqual(
    Arr.filter(session.backUpTargets, (target) =>
      Option.isNone(restoredBy(model, target)),
    ),
  )
  if (Option.isNone(model.held) && Option.isSome(currentTreeOf(state)))
    expect(currentTreeOf(state)).toEqual(Option.some(model.current))
}

/**
 * Every model a run takes from `choices`, with what each step covered,
 * a target left without a kept tree among it. A run of an odd number of
 * choices starts from a session already reviewed twice
 * (`reviewedTwice`), an even one from the bare open, so both the deep
 * line a same-role target needs and the early steps are generated.
 */
export const runOf = (choices: ReadonlyArray<number>) => {
  const steps: Array<Stepped> = []
  let model = Arr.length(choices) % 2 === 1 ? reviewedTwice(runStart) : runStart
  for (const choice of choices) {
    const step = stepOf(model, choice)
    const unkept = unkeptCovers(step.model)
    steps.push({ ...step, covers: [...step.covers, ...unkept] })
    model = step.model
  }
  return steps
}
