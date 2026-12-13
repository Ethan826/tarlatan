// Dogfood-34 ruling 3 and F5 of review mxgu14uj-is0agc: after a review
// its reviewer stopped, recorded `Unclassified`, `Crashed`, `RateLimited`
// or `MaxTurns`, no command but `correct` reads the stopped review's fact,
// and each decides as 0.3.3 did, written out rather than computed from the
// new rules: `retry` and `overrule` refused with `WrongState` alone,
// `back-up` to the open allowed, and `review` and `close --finished`
// refused with `WrongState` among their reasons, the same verdict for
// every fact. Counterexample: a new verdict for another command shared by
// every fact, which comparing the new rules with themselves would pass.
//
// Regression guards: each passes at the base (v0.3.3), where the checks
// carry no `stoppedReview`; the base run stubs out that field, its type
// and the fact classes this file imports.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import {
  Crashed,
  MaxTurns,
  RateLimited,
  type StepOutcome,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  CloseKinds,
  Review,
  SessionClose,
  type SessionCommand,
} from "../../src/domain/session.ts"
import {
  BackUp,
  BackUpToOpen,
  Overrule,
  Retry,
} from "../../src/domain/session-commands.ts"
import type { Refusal } from "../../src/features/command-refusals.ts"
import { Refused, WrongState } from "../../src/features/command-rules.ts"
import {
  NotStoppedReview,
  type StoppedReviewFact,
  StoppedWithFindings,
  StoppedWithoutFindings,
} from "../../src/features/stopped-review-fact.ts"
import { decide, ok, reviewing, wrongState } from "./command-fixtures.ts"
import { withKept } from "./command-restore-fixtures.ts"
import { finished } from "./session-fixtures.ts"

/** The four unusable outcomes a stopped review may be recorded with. */
const unusable: ReadonlyArray<readonly [string, StepOutcome]> = [
  ["Unclassified", new Unclassified()],
  ["Crashed", new Crashed({ signal: "SIGKILL" })],
  ["RateLimited", new RateLimited({ windows: [] })],
  ["MaxTurns", new MaxTurns()],
]

/** The findings a stop with findings reported (dogfood-40a ruling 1). */
const findings = [
  { id: "F1", severity: "major", file: Option.none(), summary: "S." },
]

/** Every fact `correct` may be given, and none. */
const everyFact: ReadonlyArray<Option.Option<StoppedReviewFact>> = [
  Option.none(),
  Option.some(new NotStoppedReview()),
  Option.some(new StoppedWithFindings({ reason: "cache denied", findings })),
  Option.some(new StoppedWithoutFindings({ recovery: "tl back-up op-1" })),
]

/** The first review (op 2) stopped with `outcome`. */
const stoppedWith = (outcome: StepOutcome) => [
  ...reviewing,
  finished(2, outcome),
]

/** A decision of the rules. */
type Decision = ReturnType<typeof decide>

/** What 0.3.3 decides of a command after a stopped review in `log`. */
type BaseVerdict = (log: ReadonlyArray<ProjectEvent>) => Decision

/** A refusal for exactly `reasons`. */
const refusedFor = (
  reasons: readonly [Refusal, ...ReadonlyArray<Refusal>],
): Decision => new Refused({ reasons })

/**
 * `command`'s verdict in `log` with each of {@link everyFact}, every start
 * and target kept.
 */
const verdictsWithEveryFact = (
  command: SessionCommand,
  log: ReadonlyArray<ProjectEvent>,
) =>
  Arr.map(everyFact, (fact) =>
    decide(command, log, { ...withKept, stoppedReview: fact }),
  )

/**
 * The 0.3.3 verdicts written out: `retry` and `overrule` refused with
 * `WrongState` alone, as retry's 0.3.3 matrix refuses it after a usable
 * implement and overrule's state rule is `awaitsCorrection`; `back-up` to
 * the open allowed, the recovery 0.3.3 gives.
 */
const baseVerdicts: ReadonlyArray<
  readonly [string, SessionCommand, BaseVerdict]
> = [
  ["retry", new Retry(), (log) => refusedFor([wrongState(log)])],
  [
    "overrule",
    new Overrule({ findingId: "F1", reviewOpId: Option.none() }),
    (log) => refusedFor([wrongState(log)]),
  ],
  [
    "back-up",
    new BackUp({ target: new BackUpToOpen(), keepCount: false }),
    () => ok,
  ],
]

/**
 * Asserts `command` gets `verdict`'s decision after a review stopped with
 * `outcome`, with every fact.
 */
const asInBase =
  (command: SessionCommand, verdict: BaseVerdict) =>
  ([, outcome]: readonly [string, StepOutcome]) => {
    const log = stoppedWith(outcome)
    const expected = verdict(log)
    expect(verdictsWithEveryFact(command, log)).toEqual(
      Arr.map(everyFact, () => expected),
    )
  }

/**
 * Asserts `command` is refused after a review stopped with `outcome`,
 * `WrongState` among its reasons, as 0.3.3's matrices have it (`review`
 * only after a usable implement or correct, `close --finished` only after a
 * clean review), with the same verdict for every fact.
 */
const refusedAfterStop =
  (command: SessionCommand) =>
  ([, outcome]: readonly [string, StepOutcome]) => {
    const verdicts = verdictsWithEveryFact(command, stoppedWith(outcome))
    Arr.forEach(verdicts, (verdict) => {
      expect(
        Schema.is(Refused)(verdict) &&
          Arr.some(verdict.reasons, Schema.is(WrongState)),
      ).toBe(true)
    })
    expect(verdicts).toEqual(Arr.map(verdicts, () => verdicts[0]))
  }

describe("no other command reads the fact (dogfood-34 ruling 3)", () => {
  it.each(baseVerdicts)(
    "%s decides as in 0.3.3 with every fact",
    (_name, command, verdict) => {
      Arr.forEach(unusable, asInBase(command, verdict))
    },
  )
  it.each([
    ["review", new Review()],
    ["close --finished", new SessionClose({ how: CloseKinds.Finished })],
  ])("%s is refused for its state as in 0.3.3", (_name, command) => {
    Arr.forEach(unusable, refusedAfterStop(command))
  })
})
