// An overrule elsewhere changes no command rule (dogfood-55 ruling 5, fact
// 4): for any history the commands can produce, generated as dogfood-53's
// property generates them with overrules elsewhere put where the command
// accepts them (overrule-elsewhere-history.ts), the log and its twin, the
// same `RulingAdded`s without the `FindingOverruledElsewhere`s, give at
// every point the same verdict for every member of the session command
// union but `overrule`, each with one fixed set of arguments for each
// variant whose rule differs (overrule-elsewhere-commands.ts; coordinator
// ruling R5), the same standing gate and the same scheduled review,
// back-ups included. Every ruling of the log takes the id `nextRulingId`
// gives at its point, which the run checks, so the log is one the commands
// can write, and each overrule elsewhere is checked to fall between two of
// the history's steps, so between complete command batches (coordinator
// ruling R9); the checks are in overrule-elsewhere-checks.ts. The fixed
// run is checked to judge every such member, to see an editor's and a
// reviewer's `--client` refused without a reason, passed with one and a
// reason with no departure refused (ruling R10), and to reach an overrule
// elsewhere on a superseded review, one on an answered
// finding, one followed by a back-up to its review, a `ruling add
// --supersedes` of a ruling an overrule elsewhere cites that the rules
// allow, and a point where counting the event as a `FindingOverruled`
// would change a verdict, the gate or the schedule. Since dogfood-56
// (review my6mm57i-qdhfyb F1; overrule-elsewhere-cases.ts) it also reaches
// a held back-up's second run with either `--keep-count`, a `ruling add
// --supersedes` of a superseded ruling, and `check --again` judged where a
// completed check of the current tree refuses `check`.
// Counterexample: a rule that counts the new event.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { SessionCommand } from "../../src/domain/session.ts"
import { AddRuling, Overrule } from "../../src/domain/session-commands.ts"
import { Allowed, allowed } from "../../src/features/command-rules.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import {
  backedUpAfter,
  departuresOf,
  insertedAtBoundaries,
  isAnswered,
  isSuperseded,
  rulingsWritable,
} from "./overrule-elsewhere-checks.ts"
import {
  commandsAfter,
  lastElsewhereOf,
} from "./overrule-elsewhere-commands.ts"
import {
  type ElsewhereHistory,
  elsewhereHistoryOf,
  mistakenOf,
  twinOf,
} from "./overrule-elsewhere-history.ts"
import { casesAt, checkedVerdicts } from "./overrule-elsewhere-cases.ts"
import { propertyInput, runs, seed } from "./session-line-launch-checks.ts"

/** The commands judged at one point. */
type Commands = ReadonlyArray<SessionCommand>

/**
 * What the rules decide after `events`: each of `commands`' verdicts, the
 * standing gate and the scheduled review.
 */
const decidedAfter = (
  events: ReadonlyArray<ProjectEvent>,
  commands: Commands,
) => {
  const { state } = foldSession(events)
  return {
    verdicts: commands.map((command) => allowed(command, state, good)),
    checked: checkedVerdicts(state),
    gate: Option.flatMap(openSessionOf(state), (open) => open.standingGate),
    scheduled: scheduledReviewOf(state),
  }
}

/**
 * Asserts that two decisions are equal: by their JSON first, which is
 * quick, and by `toEqual` when that differs, for its diff.
 */
const sameDecided = (
  decided: ReturnType<typeof decidedAfter>,
  twin: ReturnType<typeof decidedAfter>,
) => {
  if (JSON.stringify(decided) !== JSON.stringify(twin))
    expect(decided).toEqual(twin)
}

/** Every prefix of `events`, from the first event to all of them. */
const prefixesOf = (events: ReadonlyArray<ProjectEvent>) =>
  events.map((_, index) => events.slice(0, index + 1))

/** Whether counting the event would change a decision after `prefix`. */
const mistakeAt = (prefix: ReadonlyArray<ProjectEvent>) => {
  const commands = commandsAfter(prefix)
  return (
    JSON.stringify(decidedAfter(mistakenOf(prefix), commands)) !==
    JSON.stringify(decidedAfter(twinOf(prefix), commands))
  )
}

/** Whether counting the event would change a decision at some point. */
const mistakeMatters = (history: ElsewhereHistory) =>
  prefixesOf(history.events).some(mistakeAt)

/** What one history's run saw, beside its assertions. */
interface Seen {
  readonly judged: ReadonlyArray<SessionCommand>
  readonly supersedesElsewhere: boolean
  readonly departures: ReadonlyArray<string>
  readonly cases: ReadonlyArray<string>
}

/**
 * Whether `prefix`'s `ruling add --supersedes` names the ruling its last
 * overrule elsewhere cites, and the rules allow it.
 */
const supersedesElsewhereAt = (
  prefix: ReadonlyArray<ProjectEvent>,
  commands: Commands,
) =>
  Option.exists(lastElsewhereOf(prefix), (overrule) =>
    commands.some(
      (command) =>
        Schema.is(AddRuling)(command) &&
        Option.contains(command.supersedes, overrule.rulingId) &&
        Schema.is(Allowed)(allowed(command, foldSession(prefix).state, good)),
    ),
  )

/** Asserts fact 4 over one history, every prefix compared. */
const sameDecisions = (history: ElsewhereHistory): Seen => {
  insertedAtBoundaries(history)
  rulingsWritable(history.events)
  const judged: Array<SessionCommand> = []
  const departures = new Set<string>()
  const cases = new Set<string>()
  let supersedesElsewhere = false
  for (const prefix of prefixesOf(history.events)) {
    const commands = commandsAfter(prefix)
    judged.push(...commands)
    const decided = decidedAfter(prefix, commands)
    sameDecided(decided, decidedAfter(twinOf(prefix), commands))
    for (const each of casesAt(prefix, decided.checked)) cases.add(each)
    commands.forEach((command, index) => {
      const verdict = decided.verdicts[index]
      if (verdict === undefined) return
      for (const each of departuresOf(command, verdict)) departures.add(each)
    })
    supersedesElsewhere ||= supersedesElsewhereAt(prefix, commands)
  }
  return {
    judged,
    supersedesElsewhere,
    departures: [...departures],
    cases: [...cases],
  }
}

/** Whether every member of the command union but `Overrule` was judged. */
const everyMemberJudged = (judged: ReadonlyArray<SessionCommand>) =>
  SessionCommand.members
    .filter((member) => member !== Overrule)
    .every((member) => judged.some((command) => Schema.is(member)(command)))

/** What the fixed run reached of the cases the module comment names. */
const reachedOf = (
  histories: ReadonlyArray<ElsewhereHistory>,
  seen: ReadonlyArray<Seen>,
) => {
  const inserted = histories.flatMap((history) => history.inserted)
  return {
    everyMember: everyMemberJudged(seen.flatMap((each) => each.judged)),
    overruleJudged: seen.some((each) =>
      each.judged.some((command) => Schema.is(Overrule)(command)),
    ),
    superseded: inserted.some(isSuperseded),
    answered: inserted.some(isAnswered),
    backedUp: histories.some((history) =>
      history.inserted.some((each) => backedUpAfter(history, each)),
    ),
    supersedesElsewhere: seen.some((each) => each.supersedesElsewhere),
    mistakeMatters: histories.some(mistakeMatters),
    departures: [...new Set(seen.flatMap((each) => each.departures))].sort(),
    cases: [...new Set(seen.flatMap((each) => each.cases))].sort(),
  }
}

const fixedRun = Effect.gen(function* () {
  const histories: Array<ElsewhereHistory> = []
  const seen: Array<Seen> = []
  const result = yield* Arbitrary.checkEffect(
    propertyInput,
    ({ choices }) => {
      const history = elsewhereHistoryOf(choices)
      histories.push(history)
      seen.push(sameDecisions(history))
      return Effect.succeed(true)
    },
    { runs, seed },
  )
  expect(result).toEqual({ _tag: "Passed", runs, discards: 0 })
  expect(Arr.isReadonlyArrayNonEmpty(histories)).toBe(true)
  expect(reachedOf(histories, seen)).toEqual({
    everyMember: true,
    overruleJudged: false,
    superseded: true,
    answered: true,
    backedUp: true,
    supersedesElsewhere: true,
    mistakeMatters: true,
    departures: [
      "Correct departs with a reason",
      "Correct has a reason and no departure",
      "Correct needs a reason",
      "Implement departs with a reason",
      "Implement has a reason and no departure",
      "Implement needs a reason",
      "Review departs with a reason",
      "Review has a reason and no departure",
      "Review needs a reason",
    ],
    cases: ["check --again", "held back-up rerun", "superseded ruling"],
  })
})

/**
 * How long the fixed run may take, in milliseconds: it folds every prefix
 * of every history twice, about 6 s alone, more beside other files.
 */
const runMillis = 120_000

describe("an overrule elsewhere changes no command rule", () => {
  it.effect(
    "decides as its twin does at every point",
    () => fixedRun,
    runMillis,
  )
})
