// Facts 8 and 10 over dogfood-55's histories with settling changes
// (dogfood-56; coordinator ruling R13, review my943vyd-qvyyy3 F2): at
// every step of each history settle-elsewhere-history.ts generates, the
// change lists equal the oracle's and the four claims hold
// (change-lists-claims.ts), and the log and its twin without the
// settlements decide alike but for `review` in ruling 1's state
// (settlement-rules-checks.ts). Every launch, retry and back-up of the
// model is one the rules allow in the log before it, settlements and
// overrules included. The seeded run is checked to reach a review launched
// where the log without its `FindingSettled`s refuses `review`; an
// overrule elsewhere of a finding that has a settlement; one of a finding
// while another has a settlement in force or awaiting a review; a
// settlement awaiting a review of an earlier review's finding while a
// later review that recorded the same id awaits its correction (review
// my95ox2f-f12lh8 F1); and settlements in force and awaiting.
// Counterexamples: a rule that a settlement changes beyond ruling 1, or
// that ignores which review raised the settled finding; a generator whose
// next steps never read the settlements.
import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Array as Arr, Effect, Option, Schema } from "effect"
import {
  FindingOverruledElsewhere,
  FindingsRecorded,
  Intended,
} from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { isAwaiting, isInForce } from "../../src/domain/settlement-events.ts"
import { Review } from "../../src/domain/session.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import { Allowed } from "../../src/features/command-rules.ts"
import { someFindingOverruled } from "../../src/features/rulings.ts"
import { foldSession } from "../../src/features/session.ts"
import { decide, good } from "./command-fixtures.ts"
import { Covered, settlementsAt, stepChecked } from "./change-lists-claims.ts"
import { observed } from "./command-snapshot-fixtures.ts"
import {
  type ElsewhereStep,
  settleElsewhereHistoryOf,
} from "./settle-elsewhere-history.ts"
import { choicesArbitrary } from "./session-line-launch-checks.ts"
import type { RunStep } from "./session-line-steps.ts"
import {
  appendedBy,
  backUpAllowed,
  launchChecks,
  launchCommandOf,
  retryAllowed,
} from "./session-line-step-checks.ts"
import { settleTwinOf, stateChecked } from "./settlement-rules-checks.ts"

/** The fixed run's sequences and seed. */
const elsewhereRuns = 60
const elsewhereSeed = 20261230

/** Long enough for every command at every step on a slow runner. */
const elsewhereTimeoutMillis = 240_000

/** What the fixed run must reach, beside the kinds of fact 8. */
const Reach = {
  Opened: "a review a settlement lets run, in ruling 1's state",
  Launched: "a review launched that the log without settlements refuses",
  ElsewhereSettled: "an overrule elsewhere of a finding with a settlement",
  ElsewhereBeside:
    "an overrule elsewhere while another finding's settlement is in force " +
    "or awaits a review",
  EarlierAwaited:
    "a settlement awaiting a review of an earlier review's finding, with " +
    "the id of a finding the awaited review recorded",
} as const

/**
 * Every launch, retry and back-up `step` made is one the rules allow in
 * the log before it, as the line property checks them.
 */
const madeAsAllowed = (step: ElsewhereStep) =>
  Option.map(step.run, (run) => {
    retryAllowed(run)
    backUpAllowed(run)
    const intents = appendedBy(run).filter(Schema.is(Intended))
    intents.forEach((intent) => {
      const verdict = decide(
        launchCommandOf(intent.step.role),
        run.before.events,
        launchChecks(run.before.worktree, intent),
      )
      expect(Schema.is(Allowed)(verdict), step.name).toBe(true)
    })
  })

/** Whether `run` launched a review. */
const launchedReview = (run: RunStep) =>
  appendedBy(run).some(
    (event) => Schema.is(Intended)(event) && event.step.role === Roles.Reviewer,
  )

/**
 * Whether `step` launched a review that the log before it, without its
 * settlements, refuses.
 */
const launchedBySettlement = (step: ElsewhereStep) =>
  Option.exists(step.run, (run) => {
    if (!launchedReview(run)) return false
    const checks = { ...good, snapshot: observed(run.before.worktree) }
    const twin = decide(new Review(), settleTwinOf(step.before), checks)
    return !Schema.is(Allowed)(twin)
  })

/** What an overrule elsewhere at `step` reaches of {@link Reach}. */
const elsewhereKinds = (step: ElsewhereStep): ReadonlyArray<string> => {
  const overruled = step.events
    .slice(step.before.length)
    .filter(Schema.is(FindingOverruledElsewhere))
  const settlements = settlementsAt({ events: step.before })
  return overruled.flatMap((each) => {
    const same = (shown: (typeof settlements)[number]) =>
      shown.settled.reviewOpId === each.reviewOpId &&
      shown.settled.findingId === each.findingId
    const beside = settlements.some(
      (shown) =>
        !same(shown) && (isInForce(shown.state) || isAwaiting(shown.state)),
    )
    return [
      ...(settlements.some(same) ? [Reach.ElsewhereSettled] : []),
      ...(beside ? [Reach.ElsewhereBeside] : []),
    ]
  })
}

/**
 * Whether, after `step`, a review that asked for changes awaits its
 * correction with none of its findings overruled, and a finding of an
 * earlier review, with the id of one it recorded, has a settlement that
 * awaits a review: where a rule that ignored which review raised the
 * finding would let `review` run (review my95ox2f-f12lh8 F1).
 */
const earlierAwaited = (step: ElsewhereStep) => {
  const { state } = foldSession(step.events)
  if (!Schema.is(AwaitingHandoff)(state)) return false
  if (someFindingOverruled(state.session, state.opId)) return false
  const recorded = step.events
    .filter(Schema.is(FindingsRecorded))
    .filter((each) => each.reviewOpId === state.opId)
    .flatMap((each) => each.findings.map((finding) => finding.id))
  return settlementsAt(step).some(
    (shown) =>
      shown.settled.reviewOpId !== state.opId &&
      recorded.includes(shown.settled.findingId) &&
      isAwaiting(shown.state),
  )
}

/** Checks facts 8 and 10 at every step; returns what the history reached. */
const historyChecked = (choices: ReadonlyArray<number>) =>
  settleElsewhereHistoryOf(choices).flatMap((step) => {
    madeAsAllowed(step)
    return [
      ...stepChecked(step),
      ...(stateChecked(step.events, step.name, Option.some(step.expected))
        ? [Reach.Opened]
        : []),
      ...(earlierAwaited(step) ? [Reach.EarlierAwaited] : []),
      ...(launchedBySettlement(step) ? [Reach.Launched] : []),
      ...elsewhereKinds(step),
    ]
  })

/** The fixed run: every history checked, and what they reached. */
const fixedRun = Effect.gen(function* () {
  const reached = new Set<string>()
  const result = yield* Arbitrary.checkEffect(
    Arbitrary.all({ choices: choicesArbitrary }),
    ({ choices }) => {
      historyChecked(choices).forEach((kind) => reached.add(kind))
      return Effect.succeed(true)
    },
    { runs: elsewhereRuns, seed: elsewhereSeed },
  )
  expect(result).toEqual({ _tag: "Passed", runs: elsewhereRuns, discards: 0 })
  const wanted = [...Object.values(Reach), Covered.InForce, Covered.Awaiting]
  expect(Arr.filter(wanted, (kind) => !reached.has(kind))).toEqual([])
})

describe("settling changes in dogfood-55's histories", () => {
  it.effect(
    "keep the lists, the claims and the rules at every step",
    () => fixedRun,
    elsewhereTimeoutMillis,
  )
})
