// The check gate property's judgment and coverage (design section 8.2;
// dogfood-27 ruling 1). The reference (P2, P4) is written here in the
// test's own words, apart from src/features: a check intent of the open
// session on the current tree whose end is `Passed`, or `Failed` with no
// command of that check ending `TimedOut` (dogfood-35), or a waiver of the
// open session on that tree. At each boundary `review` and
// `close --finished` are judged with `checks` configured and without; the
// gate adds `CheckRequired` exactly where a session is open, its current
// tree is known and the reference finds nothing, whatever the command's
// state (correction finding F1), and changes no other reason.
import { expect } from "@effect/vitest"
import {
  Arbitrary,
  Array as Arr,
  Effect,
  MutableHashSet,
  Option,
  Schema,
} from "effect"
import { Failed, Passed, TimedOut } from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  CloseKinds,
  Review,
  type SessionCommand,
  SessionClose,
} from "../../src/domain/session.ts"
import type { SessionState } from "../../src/domain/session-state.ts"
import { logCheckFacts } from "../../src/features/check-facts.ts"
import { allowed, Allowed, Refused } from "../../src/features/command-rules.ts"
import { CheckRequired } from "../../src/features/command-refusals-check.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import {
  type Boundary,
  checkChoices,
  checkInserts,
  checkRestoring,
  checkRun,
  checkRuns,
  checkSeed,
  currentTreeIn,
  insertKinds,
  judgedClient,
  openedAsNamed,
} from "./check-gate-run.ts"

/** What the fixed run must cover, beside each kind of insert. */
export const coveredCases = [
  ...insertKinds,
  "restore to a checked tree",
  "two trees",
  "review gated",
  "review let through",
  "close gated",
  "close let through",
]

/** A judged command: its name and the command. */
type Judged = readonly [string, SessionCommand]

/** The commands judged. */
const judged: ReadonlyArray<Judged> = [
  ["review", new Review()],
  ["close", new SessionClose({ how: CloseKinds.Finished })],
]

/**
 * Whether an end is `Passed`, or `Failed` with no command of its own check
 * in `events` ending `TimedOut`, which reads `NotRun(TimedOut)`
 * (dogfood-35 rulings 1 and 2).
 */
const completes =
  (events: ReadonlyArray<ProjectEvent>) => (ended: CheckEnded) =>
    Schema.is(Passed)(ended.outcome) ||
    (Schema.is(Failed)(ended.outcome) &&
      !events.some(
        (event) =>
          Schema.is(CheckCommandRecorded)(event) &&
          event.opId === ended.opId &&
          Schema.is(TimedOut)(event.ending),
      ))

/** The reference (P2, P4): see the module comment. */
export const referenceSatisfied = (
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): boolean => {
  const open = openSessionOf(state)
  const tree = currentTreeIn(state)
  if (Option.isNone(open) || Option.isNone(tree)) return false
  const owner = open.value.opened.sessionId
  const completed = events
    .filter(Schema.is(CheckEnded))
    .filter(completes(events))
    .map((ended) => ended.opId)
  return events.some(
    (event) =>
      (Schema.is(CheckIntended)(event) &&
        event.sessionId === owner &&
        event.tree === tree.value &&
        completed.includes(event.opId)) ||
      (Schema.is(CheckWaived)(event) &&
        event.sessionId === owner &&
        event.tree === tree.value),
  )
}

/** The reasons of a verdict, none when it allows. */
const reasonsOf = (verdict: Allowed | Refused) =>
  Schema.is(Refused)(verdict) ? verdict.reasons : []

/**
 * Judges `review` and `close --finished` at one boundary (see the module
 * comment); returns what it covered.
 */
export const judgedAt = (boundary: Boundary): ReadonlyArray<string> => {
  const state = foldSession(boundary.events).state
  const facts = logCheckFacts(true, boundary.events, state)
  const satisfied = referenceSatisfied(boundary.events, state)
  const applies = Option.isSome(currentTreeIn(state))
  return judged.flatMap(([name, command]) => {
    const off = allowed(command, state, presumedChecks(judgedClient, true))
    const gated = presumedChecks(judgedClient, true, facts)
    const on = allowed(command, state, gated)
    const required = reasonsOf(on).some(Schema.is(CheckRequired))
    expect({ step: boundary.step, name, required }).toEqual({
      step: boundary.step,
      name,
      required: applies && !satisfied,
    })
    expect(reasonsOf(on).filter((r) => !Schema.is(CheckRequired)(r))).toEqual(
      reasonsOf(off),
    )
    if (!Schema.is(Allowed)(off)) return []
    expect(Schema.is(Allowed)(on)).toBe(satisfied)
    return [satisfied ? `${name} let through` : `${name} gated`]
  })
}

/** What one boundary of a run covers beside its judgment. */
const coveredAt = (
  boundary: Boundary,
  before: Option.Option<Boundary>,
): ReadonlyArray<string> => {
  const state = foldSession(boundary.events).state
  const tree = currentTreeIn(state)
  const earlier = Option.flatMap(before, (b) =>
    currentTreeIn(foldSession(b.events).state),
  )
  const restored =
    /^(back-up|retry)/u.test(boundary.step) &&
    boundary.inserted.length === 0 &&
    Option.getOrUndefined(tree) !== Option.getOrUndefined(earlier) &&
    referenceSatisfied(boundary.events, state)
  return [
    ...boundary.inserted.map((kind) => insertKinds[kind] ?? "unknown"),
    ...(restored ? ["restore to a checked tree"] : []),
  ]
}

/** The trees a run's check events name. */
const checkedTrees = (events: ReadonlyArray<ProjectEvent>) =>
  Arr.dedupe(
    events.flatMap((event) =>
      Schema.is(CheckIntended)(event) || Schema.is(CheckWaived)(event)
        ? [event.tree]
        : [],
    ),
  )

/** Judges one run at every boundary; returns what it covered. */
export const checkedRun = (
  restoring: boolean,
  choices: ReadonlyArray<number>,
  inserts: ReadonlyArray<{ after: number; tree: number; kind: number }>,
): ReadonlyArray<string> => {
  const boundaries = checkRun(restoring, choices, inserts)
  openedAsNamed(restoring, boundaries)
  const covered = boundaries.flatMap((boundary, index) => [
    ...judgedAt(boundary),
    ...coveredAt(boundary, Arr.get(boundaries, index - 1)),
  ])
  const last = Arr.last(boundaries)
  const trees = Option.match(last, {
    onNone: () => 0,
    onSome: (b) => checkedTrees(b.events).length,
  })
  return trees >= 2 ? [...covered, "two trees"] : covered
}

/** The property's input as one arbitrary. */
export const checkInput = {
  restoring: checkRestoring,
  choices: checkChoices,
  inserts: checkInserts,
}

/**
 * What the fixed run covers: the same input, runs and seed as the
 * property, run again recording into a set this run owns.
 */
export const checkCoverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<string>()
  const result = yield* Arbitrary.checkEffect(
    Arbitrary.all(checkInput),
    ({ restoring, choices, inserts }) => {
      checkedRun(restoring, choices, inserts).forEach((kind) => {
        MutableHashSet.add(covered, kind)
      })
      return true
    },
    { runs: checkRuns, seed: checkSeed },
  )
  const missing = coveredCases.filter(
    (kind) => !MutableHashSet.has(covered, kind),
  )
  return { result, missing }
})
