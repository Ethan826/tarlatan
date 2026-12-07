// `close --finished` and the gate (client selection design, "The gate at
// close"; dogfood-23 owner rulings 7 and 20): refused with `GateReviewOwed`
// naming Codex while no gate review stands, from the log alone and beside
// `CurrentTreeUnknown` in the preflight's order; `--without-gate` closes
// with no gate standing and is refused with `NoGateOwed` while one stands;
// every other close rule still holds under the waiver.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, SessionClose } from "../../src/domain/session.ts"
import {
  GateReviewOwed,
  NoGateOwed,
  TreeChanged,
} from "../../src/features/command-rules.ts"
import {
  CurrentTreeUnknown,
  currentTreeUnknownNext,
} from "../../src/features/command-refusals-drift.ts"
import { logRefusals } from "../../src/features/command-rules-restore.ts"
import { foldSession } from "../../src/features/session.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import {
  decide,
  good,
  implemented,
  keptOnTreeA,
  notAttested,
  observed,
  ok,
  openedKept,
  refusals,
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
const gateOwed = new GateReviewOwed({ gate: Clients.Codex })

/** Correction 3 of review 2, finished usable, its end kept on treeA. */
const correction = [
  approved(2, Roles.Corrector),
  intended(3, Roles.Corrector),
  launched(3),
  finished(3, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(3) })),
]

/** A passing Claude whole review after a correction: no gate stands. */
const claudePassed = [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole, treeA),
  ...askedF1(2),
  ...correction,
  ...reviewBatchI(4, 3, claudeWhole, treeA),
  ...reviewEnd(4, new Success()),
]

/** A passing Codex whole review: the gate stands. */
const codexPassed = [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole, treeA),
  ...reviewEnd(2, new Success()),
]

/** A passing Claude review of an implementation whose end was not kept. */
const unknownTree: ReadonlyArray<ProjectEvent> = [
  ...openedKept,
  intended(1),
  launched(1),
  finished(1, new Success()),
  ...reviewBatchI(2, 1, claudeWhole, treeA),
  ...reviewEnd(2, new Success()),
]

describe("close --finished and the gate", () => {
  it("closes once a gate review stands", () => {
    expect(decide(finishedClose, codexPassed)).toEqual(ok)
  })

  it("is refused with GateReviewOwed naming Codex after a Claude pass", () => {
    expect(refusals(finishedClose, claudePassed)).toEqual([gateOwed])
  })

  it("judges the gate from the log alone, before any observation", () => {
    const state = foldSession(claudePassed).state
    expect(
      logRefusals(finishedClose, state, presumedChecks(Clients.Claude, true)),
    ).toEqual([gateOwed])
  })

  it("lists the owed gate and an unknown current tree, in that order", () => {
    const state = foldSession(unknownTree).state
    const presumed = presumedChecks(Clients.Claude, true)
    const unknown = new CurrentTreeUnknown({ next: currentTreeUnknownNext })
    expect(logRefusals(finishedClose, state, presumed)).toEqual([
      unknown,
      gateOwed,
    ])
    expect(refusals(finishedClose, unknownTree, presumed)).toEqual([
      gateOwed,
      unknown,
    ])
  })
})

describe("close --finished --without-gate", () => {
  it("closes with no gate standing", () => {
    expect(decide(withoutGate, claudePassed)).toEqual(ok)
  })

  it("is refused with NoGateOwed while a gate stands", () => {
    expect(refusals(withoutGate, codexPassed)).toEqual([new NoGateOwed()])
  })

  it("still needs --attest and the reviewed tree", () => {
    expect(
      refusals(withoutGate, claudePassed, { ...good, attested: false }),
    ).toEqual([notAttested])
    expect(
      refusals(withoutGate, claudePassed, {
        ...good,
        snapshot: observed(treeB),
      }),
    ).toContainEqual(
      new TreeChanged({ reviewed: Option.some(treeA), current: treeB }),
    )
  })
})
