// The finding ledger with settlements (dogfood-56 rulings 10 and 11, fact
// 11): a finding settled and then overruled is "overruled", with no
// awaiting settlement, also when an overrule elsewhere follows a review
// that put the settlement in force (review my95ox2f-f12lh8 F4); an
// answered finding whose settlement is in force is
// "settled", and takes its "answered" disposition again while the
// settlement awaits a review and once it lapsed; a finding with one
// settlement in force and a later one awaiting has both; with two in
// force, the entry cites the last, its change, who logged it, the evidence
// and the review that covers it; the awaiting key is absent after an
// overrule and when only lapsed settlements are left. As `status` and
// `next --json` encode an entry (fact 5), an open finding carries
// `awaitingSettlement` until a usable review sees the change, then reads
// "settled" with no such key. Since dogfood-57 (ruling 2) the awaiting
// settlement also carries its reason, none when no review followed the
// change. Every correction
// here answers every finding of the review it corrects
// (finding-ledger-oracle.ts). Counterexamples: a wrong order of
// precedence; one of the two hidden.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  LedgerAnsweredReviewed,
  LedgerFinding,
  LedgerOverruled,
  LedgerSettled,
} from "../../src/domain/account-ledger.ts"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { FindingOverruledElsewhere } from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import * as reasons from "../../src/domain/settlement-not-counted.ts"
import { ledgerOf } from "./finding-ledger-oracle.ts"
import { changeOpId, loggedChange } from "./line-changes.ts"
import { endTree } from "./line-requests.ts"
import { overruled, ruled, rulingId } from "./rulings-fixtures.ts"
import { opId, sessionId } from "./session-fixtures.ts"
import {
  correctionOn,
  implemented,
  reviewOn,
  settlingChange,
  trees,
} from "./settlement-cases.ts"

const { e1, b, d } = trees

/** F1 of review 2 as the ledger lists it after `events`. */
const f1After = (events: ReadonlyArray<ProjectEvent>): LedgerFinding =>
  Option.getOrElse(
    Arr.findFirst(
      ledgerOf({ events, steps: [events], handoffs: new Map() }).entries.filter(
        Schema.is(LedgerFinding),
      ),
      (entry) => entry.qualifiedId === "op-2:F1",
    ),
    () => expect.unreachable("the ledger lists op-2:F1"),
  )

/**
 * F1 of review 2 after `events` as `status` and `next --json` encode an
 * entry, read back as plain JSON.
 */
const jsonOf = (events: ReadonlyArray<ProjectEvent>): object =>
  Result.getOrElse(Schema.encodeResult(LedgerFinding)(f1After(events)), () =>
    expect.unreachable("the entry encodes"),
  )

/** The settlement of change k as the ledger cites it. */
const cited = (k: number) => ({
  changeOpId: changeOpId(k),
  by: ChangeAuthors.Owner,
  evidence: "The change fixes it.",
})

/** Review 2 raised F1 on E1; correction 3 answered it on E3. */
const answered = [
  ...implemented,
  ...reviewOn(2, 1, e1),
  ...correctionOn(3, 2, e1),
]

/** Change 1 settles F1 from E3 to B; review 4 covers it. */
const settledOnB = [
  ...answered,
  ...settlingChange(1, endTree(3), b, 2),
  ...reviewOn(4, 3, b, new Success()),
]

describe("the ledger with settlements (fact 11)", () => {
  it("shows a settled, then overruled, finding as overruled alone", () => {
    const log = [
      ...implemented,
      ...reviewOn(2, 1, e1),
      ...settlingChange(1, e1, b, 2),
      ...overruled(2, "F1", 1),
    ]
    const entry = f1After(log)
    expect(Schema.is(LedgerOverruled)(entry.disposition)).toBe(true)
    expect(entry.awaitingSettlement).toEqual(Option.none())
  })

  it("puts an overrule elsewhere before a settlement in force", () => {
    expect(Schema.is(LedgerSettled)(f1After(settledOnB).disposition)).toBe(true)
    const elsewhere = new FindingOverruledElsewhere({
      sessionId,
      reviewOpId: opId(2),
      findingId: "F1",
      rulingId: rulingId(1),
      note: "Not a defect.",
    })
    const entry = f1After([...settledOnB, ruled(1), elsewhere])
    expect(Schema.is(LedgerOverruled)(entry.disposition)).toBe(true)
    expect(entry.awaitingSettlement).toEqual(Option.none())
  })

  it("puts settled before answered, answered again once not in force", () => {
    expect(f1After(settledOnB).disposition).toEqual(
      new LedgerSettled({ settlement: cited(1), reviewOpId: opId(4) }),
    )
    const awaiting = f1After([...settledOnB, ...loggedChange(2, b, d)])
    expect(Schema.is(LedgerAnsweredReviewed)(awaiting.disposition)).toBe(true)
    expect(awaiting.awaitingSettlement).toEqual(
      Option.some({
        ...cited(1),
        notCounted: Option.some(
          new reasons.ReviewGivenOtherTree({ reviewOpId: opId(4) }),
        ),
      }),
    )
    const lapsed = f1After([...settledOnB, ...loggedChange(2, b, endTree(3))])
    expect(Schema.is(LedgerAnsweredReviewed)(lapsed.disposition)).toBe(true)
    expect(lapsed.awaitingSettlement).toEqual(Option.none())
  })

  it("shows one in force and a later one awaiting, both", () => {
    const log = [
      ...settledOnB,
      ...loggedChange(2, b, d),
      ...settlingChange(3, d, b, 2),
    ]
    const entry = f1After(log)
    expect(entry.disposition).toEqual(
      new LedgerSettled({ settlement: cited(1), reviewOpId: opId(4) }),
    )
    expect(entry.awaitingSettlement).toEqual(
      Option.some({ ...cited(3), notCounted: Option.none() }),
    )
  })

  it("encodes awaitingSettlement only while a settlement awaits", () => {
    const raised = [...implemented, ...reviewOn(2, 1, e1)]
    const awaiting = [...raised, ...settlingChange(1, e1, b, 2)]
    const seen = [...awaiting, ...reviewOn(3, 2, b, new Success())]
    const overrule = [...awaiting, ...overruled(2, "F1", 1)]
    const lapsed = [...awaiting, ...loggedChange(2, b, e1)]
    expect(jsonOf(awaiting)).toMatchObject({
      disposition: { _tag: "LedgerOpen" },
      awaitingSettlement: { changeOpId: changeOpId(1) },
    })
    expect(jsonOf(seen)).toMatchObject({
      disposition: { _tag: "LedgerSettled", reviewOpId: opId(3) },
    })
    expect(Object.keys(jsonOf(seen))).not.toContain("awaitingSettlement")
    expect(Object.keys(jsonOf(overrule))).not.toContain("awaitingSettlement")
    expect(Object.keys(jsonOf(lapsed))).not.toContain("awaitingSettlement")
  })

  it("cites the last of two in force, with the review that covers it", () => {
    const log = [
      ...settledOnB,
      ...loggedChange(2, b, d),
      ...settlingChange(3, d, b, 2),
      ...reviewOn(5, 4, b, new Success()),
    ]
    const entry = f1After(log)
    expect(entry.disposition).toEqual(
      new LedgerSettled({ settlement: cited(3), reviewOpId: opId(5) }),
    )
    expect(entry.awaitingSettlement).toEqual(Option.none())
  })
})
