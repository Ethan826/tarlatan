// Dogfood-34 rulings 1, 3 and 4 (task review F1, F2, F9), `correct`'s
// rules after a review its reviewer stopped. A review recorded
// `Unclassified`, `Crashed`, `RateLimited` or `MaxTurns` whose handoff, as
// Program read it, holds the marker and at least one finding admits
// `correct`; without the marker it is `WrongState`, as before; with the
// marker and no finding it is `NoFindingsToCorrect`, whose message gives
// the back-up; with no fact (the handoff missing or changed) the state rule
// judges nothing, so `ReportsNotIntact` is the only reason. The correction
// limit still refuses, and the snapshot must be the stopped review's tree.
// That no other command's verdict depends on the fact is
// command-correct-stopped-others.test.ts. Counterexamples: admission keyed
// on the outcome alone; `WrongState` for a stop with no findings; two
// refusals for a changed handoff.
//
// New behavior: at the base (v0.3.3) stopped-review-fact.ts and
// `NoFindingsToCorrect` do not exist, so the file fails at its import; the
// `WrongState` cases are regression guards.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { SnapshotKept } from "../../src/domain/events.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import {
  Crashed,
  MaxTurns,
  RateLimited,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Correct } from "../../src/domain/session.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import {
  CorrectionsExhausted,
  NoFindingsToCorrect,
  noFindingsToCorrectNext,
  ReportsNotIntact,
  TreeChanged,
} from "../../src/features/command-rules.ts"
import {
  NotStoppedReview,
  type StoppedReviewFact,
  StoppedWithFindings,
  StoppedWithoutFindings,
} from "../../src/features/stopped-review-fact.ts"
import {
  changesAsked,
  decide,
  good,
  observed,
  ok,
  refusals,
  reviewing,
  twiceCorrected,
  wrongState,
} from "./command-fixtures.ts"
import {
  approved,
  finished,
  hash,
  intended,
  opId,
  sessionId,
  treeA,
  treeB,
} from "./session-fixtures.ts"

/** The four unusable outcomes a stopped review may be recorded with. */
const unusable: ReadonlyArray<readonly [string, StepOutcome]> = [
  ["Unclassified", new Unclassified()],
  ["Crashed", new Crashed({ signal: "SIGKILL" })],
  ["RateLimited", new RateLimited({ windows: [] })],
  ["MaxTurns", new MaxTurns()],
]

/** The back-up recovery Program renders for the refusal. */
const recovery = "tl back-up op-1 --note <reason> --attest, which restores"

/** The findings the stop reported (dogfood-40a ruling 1). */
const findings = [
  { id: "F1", severity: "major", file: Option.none(), summary: "S." },
]

const withFindings = new StoppedWithFindings({
  reason: "cache denied",
  findings,
})
const withoutFindings = new StoppedWithoutFindings({ recovery })

/** `good` with the stopped review's fact `fact`. */
const factChecks = (
  fact: Option.Option<StoppedReviewFact>,
  checks: CommandChecks = good,
): CommandChecks => ({ ...checks, stoppedReview: fact })

/** The first review (op 2) stopped with `outcome`. */
const stoppedWith = (outcome: StepOutcome) => [
  ...reviewing,
  finished(2, outcome),
]

/** The refusal of review op `n` stopped without findings. */
const noFindings = (n: number) =>
  new NoFindingsToCorrect({
    review: opId(n),
    next: noFindingsToCorrectNext(recovery),
  })

describe("correct after a stopped review (dogfood-34 ruling 1)", () => {
  it.each(unusable)("is admitted after %s with findings", (_name, outcome) => {
    const log = stoppedWith(outcome)
    expect(
      decide(new Correct(), log, factChecks(Option.some(withFindings))),
    ).toEqual(ok)
  })

  it.each(unusable)("is WrongState after %s with no marker", (_, outcome) => {
    const log = stoppedWith(outcome)
    const fact = Option.some(new NotStoppedReview())
    expect(refusals(new Correct(), log, factChecks(fact))).toEqual([
      wrongState(log),
    ])
  })

  it.each(unusable)(
    "is NoFindingsToCorrect after %s with no finding",
    (_, outcome) => {
      const log = stoppedWith(outcome)
      const reasons = refusals(
        new Correct(),
        log,
        factChecks(Option.some(withoutFindings)),
      )
      expect(reasons).toEqual([noFindings(2)])
      expect(noFindingsToCorrectNext(recovery)).toBe(
        "the review stopped before it finished and left no findings to " +
          `correct; to complete it: ${recovery}`,
      )
    },
  )

  it("refuses a missing or changed handoff once, for its reports", () => {
    const log = stoppedWith(new Unclassified())
    const checks = factChecks(Option.none(), {
      ...good,
      reportsIntact: false,
    })
    expect(refusals(new Correct(), log, checks)).toEqual([
      new ReportsNotIntact(),
    ])
  })

  it("never admits after a usable review whatever the fact", () => {
    const clean = [...reviewing, finished(2, new Success())]
    const fact = factChecks(Option.some(withFindings))
    expect(refusals(new Correct(), clean, fact)).toEqual([wrongState(clean)])
    const asked = factChecks(Option.some(withoutFindings))
    expect(decide(new Correct(), changesAsked, asked)).toEqual(ok)
  })

  it("refuses at the correction limit with CorrectionsExhausted", () => {
    const log = [
      ...twiceCorrected.slice(0, -1),
      finished(6, new Unclassified()),
    ]
    const checks = factChecks(Option.some(withFindings))
    expect(refusals(new Correct(), log, checks)).toEqual([
      new CorrectionsExhausted({ corrections: 2, limit: 2 }),
    ])
  })
})

/**
 * A session whose usable review (op 2) saw treeA, whose correction (op 3)
 * ended on treeB, and whose second review (op 4) stopped on treeB.
 */
const stoppedOnTreeB = [
  ...changesAsked,
  approved(2, Roles.Corrector),
  intended(3, Roles.Corrector),
  finished(3, new Success()),
  new SnapshotKept({
    sessionId,
    point: new KeptAtEnd({ opId: opId(3) }),
    tree: treeB,
    ref: "refs/tarlatan/s-1/kept",
    excludeDigest: hash,
  }),
  approved(3, Roles.Reviewer, treeB),
  intended(4, Roles.Reviewer),
  finished(4, new Unclassified()),
]

describe("the snapshot after a stopped review (task review F1)", () => {
  it("admits the stopped review's tree and refuses any other", () => {
    const fact = Option.some(withFindings)
    const onB = factChecks(fact, { ...good, snapshot: observed(treeB) })
    expect(decide(new Correct(), stoppedOnTreeB, onB)).toEqual(ok)
    const onA = factChecks(fact, { ...good, snapshot: observed(treeA) })
    expect(refusals(new Correct(), stoppedOnTreeB, onA)).toEqual([
      new TreeChanged({ reviewed: Option.some(treeB), current: treeA }),
    ])
  })
})
