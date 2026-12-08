// The check gate in `close --finished`'s row, and the rows of `check` and
// `check waive` decided by `allowed` alone (dogfood-27 rulings 1 and 3).
// Close: refused with `CheckRequired` with a gate review standing, beside
// `GateReviewOwed` while one is owed, and with `--without-gate` too; a check
// of the final tree lets it through. Check and waive: slice F's three
// phases, each judged only once the one before passes, so the log's
// refusals come first and the listing's and the observations' after.
// Counterexamples: `--without-gate` passing the gate; admission duplicated
// outside the rules; a listing refusal reported beside a log one.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { CloseKinds, SessionClose } from "../../src/domain/session.ts"
import { RunCheck, WaiveCheck } from "../../src/domain/session-commands.ts"
import {
  ListingRead,
  ListingUnreadable,
} from "../../src/features/check-facts.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import {
  AlreadyChecked,
  AlreadyWaived,
  CheckRequired,
  CheckStillRunning,
  ChecksNotConfigured,
  ProcessListingUnreadable,
} from "../../src/features/command-refusals-check.ts"
import { GateReviewOwed } from "../../src/features/command-rules.ts"
import { logRefusals } from "../../src/features/command-rules-restore.ts"
import { foldSession } from "../../src/features/session.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import {
  checkOf,
  configured,
  gated,
  noEnd,
  passed,
  waiverOf,
} from "./check-gate-fixtures.ts"
import {
  decide,
  good,
  implemented,
  keptOnTreeA,
  ok,
  openedKept,
  refusals,
  worktreeFailed,
  wrongState,
} from "./command-fixtures.ts"
import {
  askedF1,
  claudeWhole,
  codexWhole,
  reviewBatchI,
  reviewEnd,
} from "./gate-fixtures.ts"
import {
  approved,
  finished,
  intended,
  launched,
  opId,
  treeA,
  treeB,
} from "./session-fixtures.ts"

const finishedClose = new SessionClose({ how: CloseKinds.Finished })
const withoutGate = new SessionClose({
  how: CloseKinds.Finished,
  withoutGate: true,
})
const required = new CheckRequired({ tree: treeA })
const checkedA = [checkOf("c1", treeA, passed)]

/** A passing Codex whole review: the gate stands. */
const codexPassed = [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole, treeA),
  ...reviewEnd(2, new Success()),
]

/** A passing Claude review after a correction: the gate is owed. */
const claudePassed = [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole, treeA),
  ...askedF1(2),
  approved(2, Roles.Corrector),
  intended(3, Roles.Corrector),
  launched(3),
  finished(3, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(3) })),
  ...reviewBatchI(4, 3, claudeWhole, treeA),
  ...reviewEnd(4, new Success()),
]

/** `good` with `checks` configured and `facts` given in place. */
const checking = (facts: Partial<CommandChecks["checkFacts"]>) => ({
  ...good,
  checkFacts: { ...configured([]), ...facts },
})

describe("close --finished and the check gate (dogfood-27 ruling 1)", () => {
  it("is refused CheckRequired with a gate review standing", () => {
    expect(refusals(finishedClose, codexPassed, gated([]))).toEqual([required])
    expect(decide(finishedClose, codexPassed, gated(checkedA))).toEqual(ok)
  })

  it("lists the owed gate review, then the check", () => {
    expect(refusals(finishedClose, claudePassed, gated([]))).toEqual([
      new GateReviewOwed({ gate: Clients.Codex }),
      required,
    ])
  })

  it("is not skipped by --without-gate", () => {
    expect(refusals(withoutGate, claudePassed, gated([]))).toEqual([required])
    expect(decide(withoutGate, claudePassed, gated(checkedA))).toEqual(ok)
  })

  it("is among close's log refusals", () => {
    const state = foldSession(codexPassed).state
    const presumed = presumedChecks(Clients.Claude, true, configured([]))
    expect(logRefusals(finishedClose, state, presumed)).toEqual([required])
  })
})

describe("check and check waive by allowed alone (dogfood-27 ruling 3)", () => {
  const run = new RunCheck({ again: false })
  const again = new RunCheck({ again: true })
  const waive = new WaiveCheck()
  const unreadable = new ListingUnreadable({ reason: "ps failed" })
  const running = checkOf("c9", treeB, noEnd)

  it("allows both on an unchecked tree with every observation passing", () => {
    expect(decide(run, implemented, checking({}))).toEqual(ok)
    expect(decide(waive, implemented, checking({}))).toEqual(ok)
  })

  it("refuses from the log first, the listing then judging nothing", () => {
    const unconfigured = checking({ configured: false, listing: unreadable })
    expect(refusals(run, implemented, unconfigured)).toEqual([
      new ChecksNotConfigured(),
    ])
    const closedOff = checking({ configured: false })
    expect(refusals(run, openedKept, closedOff)).toEqual([
      wrongState(openedKept),
      new ChecksNotConfigured(),
    ])
  })

  it("refuses for the listing next, before any observation", () => {
    const listingFailed = {
      ...checking({ listing: unreadable }),
      worktreeCheckPassed: false,
    }
    expect(refusals(run, implemented, listingFailed)).toEqual([
      new ProcessListingUnreadable({ reason: "ps failed" }),
    ])
    const listed = new ListingRead({ running: [running] })
    const stillRunning = new CheckStillRunning({
      opId: OpId.make("c9"),
      holderPid: Option.none(),
    })
    const busy = checking({ listing: listed })
    expect(refusals(waive, implemented, busy)).toEqual([stillRunning])
  })

  it("refuses for the worktree once the log and the listing pass", () => {
    const listed = checking({ listing: new ListingRead({ running: [] }) })
    expect(
      refusals(run, implemented, { ...listed, worktreeCheckPassed: false }),
    ).toEqual([worktreeFailed])
  })

  it("refuses a checked tree but --again; a waived one only to waive", () => {
    const checked = checking({ items: checkedA })
    const already = new AlreadyChecked({ opId: OpId.make("c1") })
    expect(refusals(run, implemented, checked)).toEqual([already])
    expect(decide(again, implemented, checked)).toEqual(ok)
    expect(refusals(waive, implemented, checked)).toEqual([already])
    const waived = checking({ items: [waiverOf("w1", treeA)] })
    expect(decide(run, implemented, waived)).toEqual(ok)
    expect(refusals(waive, implemented, waived)).toEqual([
      new AlreadyWaived({ opId: OpId.make("w1") }),
    ])
  })
})
