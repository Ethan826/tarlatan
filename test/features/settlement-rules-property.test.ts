// A settlement changes one command rule only (dogfood-56 ruling 1, fact
// 10): for any history the commands can produce with settling changes
// (settlement-history.ts), the log and its twin, the same log without its
// `FindingSettled`s, decide alike at every step but for `review` in ruling
// 1's state, as settlement-rules-checks.ts judges it, with the generator's
// change list, or for a fixed history the one worked out by hand (review
// my95ox2f-f12lh8 F1). Every step is checked, none skipped once one opens
// a review; the fixed run and the fixed histories of facts 6 and 7
// (settlement-fixed.ts) must each reach a `review` it allows (review
// my7pzfyl-g3mm42 F3). dogfood-55's
// histories with settling changes are in settle-elsewhere-property.test.ts.
// Counterexample: a close, gate or schedule rule that reads the event.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"
import {
  BackedUp,
  ChangeRecorded,
  Finished,
  SnapshotKept,
  StepRetried,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { choicesArbitrary } from "./session-line-launch-checks.ts"
import { type FixedHistory, fixedHistories } from "./settlement-fixed.ts"
import { settlementHistoryOf } from "./settlement-history.ts"
import { stateChecked } from "./settlement-rules-checks.ts"

/** The fixed run's sequences and seed. */
const rulesRuns = 40
const rulesSeed = 20261229

/** Long enough for every command at every step. */
const rulesTimeoutMillis = 120_000

/**
 * Checks one history at every step, none skipped (review my7pzfyl-g3mm42
 * F3); returns whether some step took the exception.
 */
const rulesChecked = (choices: ReadonlyArray<number>) => {
  const { steps } = settlementHistoryOf(choices)
  const opened = steps.map((step) =>
    stateChecked(step.events, step.name, Option.some(step.expected)),
  )
  return opened.some((each) => each)
}

/** Whether `prefix` begins with every event of `events`, the same ones. */
const startsWith = (
  prefix: ReadonlyArray<ProjectEvent>,
  events: ReadonlyArray<ProjectEvent>,
) =>
  events.length <= prefix.length &&
  events.every((event, index) => prefix[index] === event)

/**
 * Whether `event` can move the current tree (ruling 8). A change's kept
 * tree comes before its `ChangeRecorded`, which moves it.
 */
const movesTree = (event: ProjectEvent) =>
  (Schema.is(SnapshotKept)(event) && Schema.is(KeptAtEnd)(event.point)) ||
  Schema.is(ChangeRecorded)(event) ||
  Schema.is(Finished)(event) ||
  Schema.is(BackedUp)(event) ||
  Schema.is(StepRetried)(event)

/**
 * The hand-worked current change list after `prefix`, a prefix of a fixed
 * history: that of the longest fixed history it begins with, when no
 * event after that history's end can move the current tree; none
 * otherwise (review my95ox2f-f12lh8 F1).
 */
const handListAfter = (
  prefix: ReadonlyArray<ProjectEvent>,
): Option.Option<ReadonlyArray<OpId>> => {
  const longest = Arr.reduce(
    fixedHistories.filter((history) => startsWith(prefix, history.events)),
    Option.none<FixedHistory>(),
    (found, history) =>
      Option.exists(found, (it) => it.events.length >= history.events.length)
        ? found
        : Option.some(history),
  )
  return Option.flatMap(longest, (history) =>
    prefix.slice(history.events.length).some(movesTree)
      ? Option.none()
      : Option.some(history.list),
  )
}

/**
 * Checks every prefix of each fixed history of facts 6 and 7
 * (settlement-fixed.ts), with its hand-worked list; returns whether one
 * took the exception.
 */
const fixedChecked = () => {
  const opened = fixedHistories.flatMap((history) =>
    history.events.map((_, index) => {
      const prefix = history.events.slice(0, index + 1)
      const name = `${history.name}, event ${String(index)}`
      return stateChecked(prefix, name, handListAfter(prefix))
    }),
  )
  return opened.some((each) => each)
}

/** Whether the fixed run reaches a review a settlement lets run. */
const reachedOverFixedRun = Effect.gen(function* () {
  let reached = false
  yield* Arbitrary.checkEffect(
    Arbitrary.all({ choices: choicesArbitrary }),
    ({ choices }) => {
      reached = rulesChecked(choices) || reached
      return true
    },
    { runs: rulesRuns, seed: rulesSeed },
  )
  return reached
})

describe("a settlement and the command rules", () => {
  it.prop(
    "decide alike with and without the settlements, but review in ruling " +
      "1's state",
    { choices: choicesArbitrary },
    ({ choices }) => {
      rulesChecked(choices)
      return true
    },
    {
      arbitrary: { runs: rulesRuns, seed: rulesSeed },
      timeout: rulesTimeoutMillis,
    },
  )

  it(
    "decide so after every event of the fixed histories",
    () => {
      expect(fixedChecked()).toBe(true)
    },
    rulesTimeoutMillis,
  )

  it.effect(
    "reach, over the fixed run, a review a settlement lets run",
    () =>
      Effect.map(reachedOverFixedRun, (reached) => {
        expect(reached).toBe(true)
      }),
    rulesTimeoutMillis,
  )
})
