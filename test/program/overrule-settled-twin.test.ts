// `overrule` with an explicit qualified id, with and without settlements
// (dogfood-56 fact 10; review my9ekknj-kbdqgt F1; dogfood-57 fact 1): on a
// log where F1's settlement is in force and on its twin without
// `FindingSettled`, the two ledgers give F1 different dispositions, and the
// check of fact 10 (settlement-rules-checks.ts) judges `overrule` of every
// listed finding on each log with that log's own ledger and finds the same
// verdict; a recording judge shows that the comparison judged the verdicts
// of each log on that log's state with that log's ledger, which differ
// (review my9kjgqb-l9h6k6 F4). Program's `overrule` of `op-2:F1` is
// allowed on both logs and appends a `FindingOverruledElsewhere` on each.
// The verdict reads the ledger of the log it judges: after an overrule
// elsewhere of F2, the same `overrule` of `op-2:F2` is refused there and
// allowed on the log before it. Counterexamples: `overrule` left out of
// the comparison; one ledger used for both logs; two equal refusals.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import {
  LedgerFinding,
  type LedgerEntry,
  LedgerSettled,
} from "../../src/domain/account-ledger.ts"
import { FindingOverruledElsewhere } from "../../src/domain/events.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import {
  Allowed,
  allowed,
  FindingOverruledAlready,
  Refused,
} from "../../src/features/command-rules.ts"
import { foldSession } from "../../src/features/session.ts"
import { ledgerOf } from "../features/finding-ledger-oracle.ts"
import { ruled, rulingId } from "../features/rulings-fixtures.ts"
import { opId, sessionId } from "../features/session-fixtures.ts"
import {
  implemented,
  reviewOn,
  settlingChange,
  trees,
} from "../features/settlement-cases.ts"
import {
  explicitOverrulesOf,
  type Judge,
  overruleVerdict,
  ownLedger,
} from "../features/overrule-verdicts.ts"
import {
  settleTwinOf,
  stateChecked,
} from "../features/settlement-rules-checks.ts"
import { overruleOver } from "./overrule-ledger-run.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

const { e1, b } = trees

/**
 * Review 2 raised F1 and F2 on E1; change 1 settles F1 on B; review 3
 * passes on B, so F1's settlement is in force.
 */
const settled = [
  ...implemented,
  ...reviewOn(2, 1, e1, new ChangesRequested(), ["F1", "F2"]),
  ...settlingChange(1, e1, b, 2),
  ...reviewOn(3, 2, b, new Success()),
]

/** The same log without its settlement. */
const twin = settleTwinOf(settled)

/** The log after an overrule elsewhere of F2. */
const f2Overruled = [
  ...settled,
  ruled(1),
  new FindingOverruledElsewhere({
    sessionId,
    reviewOpId: opId(2),
    findingId: "F2",
    rulingId: rulingId(1),
    note: "Not a defect.",
  }),
]

/** The qualified id an `overrule` names; the bare id when it names none. */
const qualifiedOf = (overrule: Overrule): string =>
  Option.match(overrule.reviewOpId, {
    onNone: () => overrule.findingId,
    onSome: (reviewOpId) => `${reviewOpId}:${overrule.findingId}`,
  })

/** Whether a verdict allows the command. */
const isAllowed = Schema.is(Allowed)

/** `overrule op-2:<findingId>`. */
const ofReview2 = (findingId: string) =>
  new Overrule({ findingId, reviewOpId: Option.some(opId(2)) })

/** The disposition of `op-2:<findingId>` in the ledger of `events`. */
const dispositionOf = (events: ReadonlyArray<ProjectEvent>, id: string) =>
  Option.map(
    Arr.findFirst(
      ledgerOf({ events, steps: [events], handoffs: new Map() }).entries,
      (entry) =>
        Schema.is(LedgerFinding)(entry) && entry.qualifiedId === `op-2:${id}`,
    ),
    (entry) => (Schema.is(LedgerFinding)(entry) ? entry.disposition : entry),
  )

/** What a verdict was judged on: the state and the ledger. */
interface Judged {
  readonly state: unknown
  readonly ledger: ReadonlyArray<LedgerEntry>
}

/** What a verdict judged with the log `events` and its own ledger gets. */
const judgedOn = (events: ReadonlyArray<ProjectEvent>): Judged => ({
  state: foldSession(events).state,
  ledger: ownLedger(events),
})

/** A judge that records what each verdict was judged on, in order. */
const recording = () => {
  const calls: Array<Judged> = []
  const judge: Judge = (command, state, checks) => {
    calls.push({ state, ledger: checks.ledger })
    return allowed(command, state, checks)
  }
  return { calls, judge }
}

/** The overrules elsewhere Program appended for `op-2:F1` over `events`. */
const appendedFor = (events: ReadonlyArray<ProjectEvent>) =>
  withHarness({}, (harness) =>
    Effect.map(
      overruleOver(harness, events, {}, "F1", Option.some(opId(2))),
      (run) => ({
        succeeded: Result.isSuccess(run.result),
        appended: run.batches
          .flat()
          .filter(Schema.is(FindingOverruledElsewhere))
          .map((each) => `${each.reviewOpId}:${each.findingId}`),
      }),
    ),
  )

describe("a qualified overrule with and without settlements (fact 1)", () => {
  it("lists F1 settled on one log and not on its twin", () => {
    expect(
      Option.exists(dispositionOf(settled, "F1"), Schema.is(LedgerSettled)),
    ).toBe(true)
    expect(Option.isSome(dispositionOf(twin, "F1"))).toBe(true)
    expect(
      Option.exists(dispositionOf(twin, "F1"), Schema.is(LedgerSettled)),
    ).toBe(false)
  })

  it("judges overrule of every listed finding alike, each own ledger", () => {
    expect(explicitOverrulesOf(settled).map(qualifiedOf)).toEqual([
      "op-2:F1",
      "op-2:F2",
    ])
    expect(stateChecked(settled, "settled", Option.none())).toBe(false)
    for (const id of ["F1", "F2"]) {
      expect(isAllowed(overruleVerdict(settled, ofReview2(id)))).toBe(true)
      expect(isAllowed(overruleVerdict(twin, ofReview2(id)))).toBe(true)
    }
  })

  it("gives each verdict of the comparison its own log's ledger", () => {
    const { calls, judge } = recording()
    expect(stateChecked(settled, "settled", Option.none(), judge)).toBe(false)
    expect(ownLedger(settled)).not.toEqual(ownLedger(twin))
    expect(calls).toEqual([
      ...Arr.replicate(judgedOn(settled), 2),
      ...Arr.replicate(judgedOn(twin), 2),
    ])
  })

  it("reads the ledger of the log it judges", () => {
    expect(isAllowed(overruleVerdict(settled, ofReview2("F2")))).toBe(true)
    expect(overruleVerdict(f2Overruled, ofReview2("F2"))).toEqual(
      new Refused({
        reasons: [new FindingOverruledAlready({ findingId: "F2" })],
      }),
    )
  })

  it.effect(
    "lets Program overrule op-2:F1 on both logs, appending on each",
    () =>
      Effect.gen(function* () {
        const expected = { succeeded: true, appended: ["op-2:F1"] }
        expect(yield* appendedFor(settled)).toEqual(expected)
        expect(yield* appendedFor(twin)).toEqual(expected)
      }),
    repositoryHarnessMillis,
  )
})
