// The check gate of `review` and `close --finished` in Features
// (dogfood-27 ruling 1): with `checks` configured, the current tree needs a
// completed check (`Passed` or `Failed`) or a waiver of this session on that
// very tree. A `NotRun`, a check with no end, a check or waiver of another
// tree or another session never counts; a `NotRun` after a `Passed` on the
// tree takes nothing away. The gate is judged from the log (`logRefusals`),
// keeps an armed waiver, and never gates a close that is not finished.
// Counterexamples: `NotRun` counted; the latest record taken over the
// satisfying one; a gate keyed on any check in the session, on the op, or
// on another session's check; a gate wired without configuration.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import {
  type CloseKind,
  CloseKinds,
  Review,
  SessionClose,
} from "../../src/domain/session.ts"
import type { CheckItem } from "../../src/features/check-record.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import { CheckRequired } from "../../src/features/command-refusals-check.ts"
import { keepsArmedWaiver } from "../../src/features/command-refusals-gate.ts"
import { logRefusals } from "../../src/features/command-rules-restore.ts"
import { foldSession } from "../../src/features/session.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import {
  checkOf,
  configured,
  failed,
  gated,
  noEnd,
  notRun,
  otherSession,
  passed,
  waiverOf,
} from "./check-gate-fixtures.ts"
import {
  codex,
  decide,
  implemented,
  interrupted,
  ok,
  openedKept,
  refusals,
  twiceCorrected,
  wrongState,
} from "./command-fixtures.ts"
import { treeA, treeB } from "./session-fixtures.ts"

const required = new CheckRequired({ tree: treeA })
const review = new Review()

/** The reasons review is refused for after an implement, with `item`. */
const refusedWith = (item: CheckItem) =>
  refusals(review, implemented, gated([item]))

/** Review's verdict after an implement with `items` in the log. */
const reviewWith = (items: ReadonlyArray<CheckItem>) =>
  decide(review, implemented, gated(items))

/** A close of `how` decided in `log` with checks and no check run. */
const unchecked = (how: CloseKind, log: Parameters<typeof decide>[1]) =>
  decide(new SessionClose({ how }), log, gated([]))

describe("the check gate: what counts (dogfood-27 ruling 1)", () => {
  it("refuses review with CheckRequired naming the current tree", () => {
    expect(refusals(review, implemented, gated([]))).toEqual([required])
  })

  it("passes on a Passed, a Failed or a waiver of this tree", () => {
    expect(reviewWith([checkOf("c1", treeA, passed)])).toEqual(ok)
    expect(reviewWith([checkOf("c1", treeA, failed)])).toEqual(ok)
    expect(reviewWith([waiverOf("w1", treeA)])).toEqual(ok)
  })

  it("counts no NotRun, no check without an end, nothing of tree B", () => {
    expect(refusedWith(checkOf("c1", treeA, notRun))).toEqual([required])
    expect(refusedWith(checkOf("c1", treeA, noEnd))).toEqual([required])
    expect(refusedWith(checkOf("c1", treeB, passed))).toEqual([required])
    expect(refusedWith(waiverOf("w1", treeB))).toEqual([required])
  })

  it("counts nothing of another session, on this very tree (P4)", () => {
    const theirs = checkOf("c1", treeA, passed, otherSession)
    expect(refusedWith(theirs)).toEqual([required])
    expect(refusedWith(waiverOf("w1", treeA, otherSession))).toEqual([required])
  })

  it("keeps a Passed when a later NotRun on the same tree follows it", () => {
    const items = [
      checkOf("c1", treeA, passed),
      checkOf("c2", treeA, notRun),
      checkOf("c3", treeA, noEnd),
    ]
    expect(reviewWith(items)).toEqual(ok)
  })

  it("gates nothing without checks, whatever the log holds", () => {
    const unconfigured: CommandChecks = {
      ...codex,
      checkFacts: {
        ...configured([checkOf("c1", treeA, passed)]),
        configured: false,
      },
    }
    expect(decide(review, implemented, unconfigured)).toEqual(ok)
  })

  it("is judged beside the state rule (correction finding F1)", () => {
    const early = refusals(review, openedKept, gated([]))
    expect(early).toContainEqual(wrongState(openedKept))
    expect(early).toContainEqual(required)
    const close = new SessionClose({ how: CloseKinds.Finished })
    const closed = refusals(close, implemented, gated([]))
    expect(closed).toContainEqual(wrongState(implemented))
    expect(closed).toContainEqual(required)
    const checked = gated([checkOf("c1", treeA, passed)])
    expect(refusals(close, implemented, checked)).not.toContainEqual(required)
  })
})

describe("the check gate from the log (dogfood-27 ruling 2)", () => {
  it("is among review's log refusals, with every observation presumed", () => {
    const state = foldSession(implemented).state
    const presumed = presumedChecks(Clients.Codex, true, configured([]))
    expect(logRefusals(review, state, presumed)).toEqual([required])
  })

  it("keeps an armed waiver", () => {
    expect(keepsArmedWaiver(required)).toBe(true)
  })
})

describe("closes that are not finished are never gated", () => {
  it("closes --abandoned, --interrupted and --unconverged unchecked", () => {
    expect(unchecked(CloseKinds.Abandoned, implemented)).toEqual(ok)
    expect(unchecked(CloseKinds.Interrupted, interrupted)).toEqual(ok)
    expect(unchecked(CloseKinds.Unconverged, twiceCorrected)).toEqual(ok)
  })
})
