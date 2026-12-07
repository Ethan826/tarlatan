// A review passes (client selection design, "The policy", F4; dogfood-23
// owner ruling 2): usable, and succeeded, or asked for changes with at
// least one recorded finding and every one overruled. `awaitsClose` judges
// the awaited review with the same predicate, so the two agree on every
// review state enumerated here: each outcome, each findings record (none,
// an empty list, one, two), each set of overrules of the review's own
// findings, and the same id overruled on another review.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import {
  ChangesRequested,
  Crashed,
  RateLimited,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import type { SessionAttempt } from "../../src/domain/session-state.ts"
import {
  awaitsClose,
  openSessionOf,
  reviewPasses,
} from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { implemented } from "./command-fixtures.ts"
import { codexWhole, reviewBatchI, reviewEnd } from "./gate-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { opId } from "./session-fixtures.ts"

/** One enumerated review state. */
interface Case {
  readonly outcome: StepOutcome
  readonly findings: Option.Option<ReadonlyArray<string>>
  readonly overrules: ReadonlyArray<string>
  readonly elsewhere: boolean
}

/** The log of one case: review 2 of implementation 1, then its overrules. */
const logOf = (c: Case): ReadonlyArray<ProjectEvent> => [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole),
  ...reviewEnd(2, c.outcome, c.findings),
  ...Arr.flatMap(c.overrules, (id, index) => overruled(2, id, index + 1)),
  ...(c.elsewhere ? overruled(9, "F1", 9) : []),
]

/** Review 2 of the folded session, with the session. */
const reviewIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(openSessionOf(foldSession(log).state), (session) =>
    Option.map(
      Arr.findFirst(
        session.attempts,
        (attempt: SessionAttempt) => attempt.intent.opId === opId(2),
      ),
      (attempt) => ({ session, attempt }),
    ),
  )

/** Whether review 2 passes in the log. */
const passesIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.exists(reviewIn(log), ({ session, attempt }) =>
    reviewPasses(session, attempt),
  )

const outcomes: ReadonlyArray<StepOutcome> = [
  new Success(),
  new ChangesRequested(),
  new Crashed({ signal: "SIGKILL" }),
  new Unclassified(),
  new RateLimited({ windows: [] }),
]

const findingsRecords: ReadonlyArray<Option.Option<ReadonlyArray<string>>> = [
  Option.none(),
  Option.some([]),
  Option.some(["F1"]),
  Option.some(["F1", "F2"]),
]

/** The one subset of no ids. */
const emptySubsets: ReadonlyArray<ReadonlyArray<string>> = [[]]

/** Every subset of `ids`. */
const subsets = (
  ids: ReadonlyArray<string>,
): ReadonlyArray<ReadonlyArray<string>> =>
  Arr.reduce(ids, emptySubsets, (all, id) => [
    ...all,
    ...Arr.map(all, (subset) => [...subset, id]),
  ])

/** The cases of one outcome, findings record and overrules. */
const casesWith = (
  outcome: StepOutcome,
  findings: Option.Option<ReadonlyArray<string>>,
  overrules: ReadonlyArray<string>,
): ReadonlyArray<Case> =>
  Arr.map([false, true], (elsewhere) => ({
    outcome,
    findings,
    overrules,
    elsewhere,
  }))

/** The cases of one outcome and findings record. */
const casesFor = (
  outcome: StepOutcome,
  findings: Option.Option<ReadonlyArray<string>>,
): ReadonlyArray<Case> =>
  Arr.flatMap(subsets(Option.getOrElse(findings, () => [])), (overrules) =>
    casesWith(outcome, findings, overrules),
  )

/** Every enumerated case. */
const cases: ReadonlyArray<Case> = Arr.flatMap(outcomes, (outcome) =>
  Arr.flatMap(findingsRecords, (findings) => casesFor(outcome, findings)),
)

const changes = new ChangesRequested()

describe("reviewPasses", () => {
  it("never passes changes asked with no findings block", () => {
    const log = logOf({
      outcome: changes,
      findings: Option.none(),
      overrules: [],
      elsewhere: true,
    })
    expect(passesIn(log)).toBe(false)
  })

  it("never passes changes asked with findings none overruled", () => {
    const log = logOf({
      outcome: changes,
      findings: Option.some(["F1"]),
      overrules: [],
      elsewhere: false,
    })
    expect(passesIn(log)).toBe(false)
  })

  it("passes changes asked once every finding is overruled", () => {
    const log = logOf({
      outcome: changes,
      findings: Option.some(["F1", "F2"]),
      overrules: ["F1", "F2"],
      elsewhere: false,
    })
    expect(passesIn(log)).toBe(true)
  })

  it(
    "does not pass two findings with one overruled, or the same id " +
      "overruled on another review",
    () => {
      const one = logOf({
        outcome: changes,
        findings: Option.some(["F1", "F2"]),
        overrules: ["F1"],
        elsewhere: false,
      })
      expect(passesIn(one)).toBe(false)
      const elsewhere = logOf({
        outcome: changes,
        findings: Option.some(["F1"]),
        overrules: [],
        elsewhere: true,
      })
      expect(passesIn(elsewhere)).toBe(false)
    },
  )

  it("agrees with awaitsClose on every enumerated review state", () => {
    expect(Arr.length(cases)).toBeGreaterThan(40)
    Arr.forEach(cases, (c) => {
      const log = logOf(c)
      const closes = awaitsClose(foldSession(log).state)
      expect([c, passesIn(log)]).toEqual([c, closes])
    })
  })
})
