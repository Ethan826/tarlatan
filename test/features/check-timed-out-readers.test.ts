// Every Features reader of a check's ended outcome reads it through the
// read outcome (dogfood-35 ruling 1): `checkStanding`, `isCompleted`, so
// admission's `AlreadyChecked` and the gate, and status's `latest` and
// `satisfied`, which the brief and close show. A check that timed out does
// not satisfy the gate, does not refuse `tl check` or `tl check waive`, is
// `latest` as `NotRun(TimedOut)` with each entry's own ending, and never
// `satisfied`; an earlier completed check of the tree still stands, and a
// later completed check or waiver stands. A check with no end and a
// `TimedOut` entry reads running or interrupted as before. New behavior,
// failing on the base, except the rows marked as regression guards.
// Counterexamples: any reader keyed on the recorded outcome.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { Failed, Passed } from "../../src/domain/check-endings.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  isCompleted,
  runRefusals,
  waiveRefusals,
} from "../../src/features/check-admission.ts"
import {
  CheckEndedWith,
  CheckInterrupted,
  CheckRunning,
  checkStanding,
} from "../../src/features/check-liveness.ts"
import type { CheckItem } from "../../src/features/check-record.ts"
import { standingCheckOn } from "../../src/features/check-shown.ts"
import { sessionChecksOf } from "../../src/features/check-status.ts"
import { satisfiedOn } from "../../src/features/command-rules-checked.ts"
import {
  AlreadyChecked,
  AlreadyWaived,
} from "../../src/features/command-refusals-check.ts"
import { configured, waiverOf } from "./check-gate-fixtures.ts"
import { launcherOf, row } from "./check-record-fixtures.ts"
import { sessionId, treeA, treeB } from "./session-fixtures.ts"
import {
  one,
  timedCheckOf,
  timedOut,
  timedOutRead,
  zero,
} from "./check-timed-out-fixtures.ts"

/** A check `op` of `tree` whose second entry timed out: recorded `Failed`. */
const timeoutOf = (op: string, tree = treeA) =>
  timedCheckOf(op, tree, [zero, timedOut], Option.some(new Failed()))

/** A check `op` of `tree` that failed with no timeout. */
const failedOf = (op: string, tree = treeA) =>
  timedCheckOf(op, tree, [zero, one], Option.some(new Failed()))

/** A check `op` of `tree` that passed. */
const passedOf = (op: string, tree = treeA) =>
  timedCheckOf(op, tree, [zero], Option.some(new Passed()))

/** The facts of admission over `items` on tree A, nothing running. */
const factsOf = (items: ReadonlyArray<CheckItem>) => ({
  configured: true,
  tree: Option.some(treeA),
  items,
  running: [],
})

/** The refusals of `tl check` and `tl check waive` over `items`. */
const admissionOver = (items: ReadonlyArray<CheckItem>) => ({
  check: runRefusals(factsOf(items), false),
  waive: waiveRefusals(factsOf(items)),
})

/** Status's checks of tree A over `items`, read from the log alone. */
const statusOver = (items: ReadonlyArray<CheckItem>) =>
  sessionChecksOf(items, Option.some(treeA), Result.succeed([]), [])

/** A check's op id as status names it. */
const opOf = (op: string) => OpId.make(op)

describe("the readers of a timed-out check (dogfood-35 ruling 1)", () => {
  it("checkStanding gives the read outcome", () => {
    expect(checkStanding(timeoutOf("ck-1"), [])).toEqual(
      new CheckEndedWith({ outcome: timedOutRead }),
    )
    expect(checkStanding(failedOf("ck-1"), [])).toEqual(
      new CheckEndedWith({ outcome: new Failed() }),
    )
  })

  it("an unended check with a TimedOut entry runs or reads interrupted", () => {
    const unended = {
      ...timedCheckOf("ck-1", treeA, [timedOut], Option.none()),
      launcher: launcherOf("ck-1"),
    }
    expect(checkStanding(unended, [row(600, 600, 990)])).toEqual(
      new CheckRunning(),
    )
    expect(checkStanding(unended, [])).toEqual(new CheckInterrupted())
  })

  it("isCompleted and the gate refuse a timed-out check", () => {
    expect(isCompleted(timeoutOf("ck-1"))).toBe(false)
    expect(isCompleted(failedOf("ck-1"))).toBe(true)
    expect(satisfiedOn(sessionId, treeA, [timeoutOf("ck-1")])).toBe(false)
    const later = [timeoutOf("ck-1"), failedOf("ck-2")]
    expect(satisfiedOn(sessionId, treeA, later)).toBe(true)
    const waived = [timeoutOf("ck-1"), waiverOf("ck-2", treeA)]
    expect(satisfiedOn(sessionId, treeA, waived)).toBe(true)
  })

  it("admits check and waive after a timeout only", () => {
    expect(admissionOver([timeoutOf("ck-1")])).toEqual({ check: [], waive: [] })
  })

  it("names the earlier completed check, not the later timeout", () => {
    const refused = new AlreadyChecked({ opId: opOf("ck-1") })
    expect(admissionOver([passedOf("ck-1"), timeoutOf("ck-2")])).toEqual({
      check: [refused],
      waive: [refused],
    })
  })

  it("refuses as in 0.3.4 after a completed check (regression guard)", () => {
    const refused = new AlreadyChecked({ opId: opOf("ck-1") })
    expect(admissionOver([failedOf("ck-1")])).toEqual({
      check: [refused],
      waive: [refused],
    })
    expect(admissionOver([waiverOf("ck-1", treeA)]).waive).toEqual([
      new AlreadyWaived({ opId: opOf("ck-1") }),
    ])
  })

  it("status: the timeout is latest as NotRun(TimedOut), not satisfied", () => {
    const checks = statusOver([timeoutOf("ck-1")])
    expect(Option.getOrUndefined(checks.latest)).toMatchObject({
      _tag: "ShownCheck",
      opId: opOf("ck-1"),
      outcome: timedOutRead,
      entries: [{ ending: zero }, { ending: timedOut }],
    })
    expect(checks.satisfied).toEqual(Option.none())
  })

  it("status: the earlier satisfying check stays satisfied", () => {
    const checks = statusOver([passedOf("ck-1"), timeoutOf("ck-2")])
    expect(Option.map(checks.latest, (shown) => shown.opId)).toEqual(
      Option.some(opOf("ck-2")),
    )
    expect(Option.map(checks.satisfied, (shown) => shown.opId)).toEqual(
      Option.some(opOf("ck-1")),
    )
  })

  it("standingCheckOn: none for a timeout; a later check or waiver", () => {
    const shownOp = (items: ReadonlyArray<CheckItem>) =>
      Option.map(standingCheckOn(configured(items), treeA), (s) => s.opId)
    expect(shownOp([timeoutOf("ck-1")])).toEqual(Option.none())
    expect(shownOp([timeoutOf("ck-1"), failedOf("ck-2")])).toEqual(
      Option.some(opOf("ck-2")),
    )
    expect(shownOp([timeoutOf("ck-1"), waiverOf("ck-2", treeA)])).toEqual(
      Option.some(opOf("ck-2")),
    )
    expect(shownOp([passedOf("ck-1"), timeoutOf("ck-2")])).toEqual(
      Option.some(opOf("ck-1")),
    )
    const otherTree = [timeoutOf("ck-1", treeB), passedOf("ck-2", treeB)]
    expect(shownOp(otherTree)).toEqual(Option.none())
  })
})
