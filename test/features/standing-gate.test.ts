// The standing gate on hand-built lines (client selection design, "The
// policy", "Adversarial review"; dogfood-23 owner rulings 2, 6 and 22): a
// gate review is Codex on the whole tree under the legacy map; it stands
// once it passes and no usable correction follows it on the current line;
// a later passing review, an overrule or a logged change does not unseat
// it; a back-up past it, a withdrawn or unusable gate never counts (C6,
// C7), at every event prefix of a crash or usage-limit stop and the back-up
// after it (correction 2, finding F6); and a review the line accepts with no
// `ReviewScoped` is whole.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  ChangesRequested,
  Crashed,
  RateLimited,
  Success,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import {
  awaitsClose,
  gateOwed,
  openSessionOf,
} from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { implemented, keptOnTreeA } from "./command-fixtures.ts"
import {
  askedF1,
  claudeSince,
  claudeWhole,
  codexSince,
  codexWhole,
  reviewBatchI,
  reviewEnd,
} from "./gate-fixtures.ts"
import { backUp, retried, toAttempt, toOpen } from "./line-requests.ts"
import { loggedChange, changeTree } from "./line-changes.ts"
import { overruled } from "./rulings-fixtures.ts"
import {
  approved,
  endedByOwner,
  finished,
  intended,
  launched,
  opId,
  treeA,
} from "./session-fixtures.ts"

/** The standing gate the log folds to; none with no session open. */
const gateOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(
    openSessionOf(foldSession(log).state),
    (session) => session.standingGate,
  )

/** The state the log folds to. */
const stateOf = (log: ReadonlyArray<ProjectEvent>) => foldSession(log).state

/** Correction n of review m, finished with success and its end kept. */
const correction = (n: number, m: number): ReadonlyArray<ProjectEvent> => [
  approved(m, Roles.Corrector),
  intended(n, Roles.Corrector),
  launched(n),
  finished(n, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(n) })),
]

const codexClean = [...implemented, ...reviewBatchI(2, 1, codexWhole)]
const codexPassed = [...codexClean, ...reviewEnd(2, new Success())]
const codexAsked = [...codexClean, ...askedF1(2)]
const allOverruled = [...codexAsked, ...overruled(2, "F1", 1)]

describe("the standing gate", () => {
  it("is a passing Codex whole review, and reads one with no scope", () => {
    expect(gateOf(codexPassed)).toEqual(Option.some(opId(2)))
    const unscoped = [
      ...implemented,
      approved(1, Roles.Reviewer),
      intended(2, Roles.Reviewer),
      launched(2),
      finished(2, new Success()),
    ]
    expect(gateOf(unscoped)).toEqual(Option.some(opId(2)))
    expect(gateOwed(stateOf(codexPassed))).toBe(false)
  })

  it("is not a passing Claude whole review or a Codex since-last one", () => {
    const corrected = [...codexAsked, ...correction(3, 2)]
    ;[claudeWhole, codexSince].forEach((by) => {
      const log = [
        ...corrected,
        ...reviewBatchI(4, 3, by),
        ...reviewEnd(4, new Success()),
      ]
      expect(gateOf(log)).toEqual(Option.none())
      expect(gateOwed(stateOf(log))).toBe(true)
    })
  })

  it("stands though not last: all overruled, then a Claude pass", () => {
    expect(gateOf(allOverruled)).toEqual(Option.some(opId(2)))
    const reReviewed = [
      ...allOverruled,
      ...reviewBatchI(3, 2, claudeSince, treeA, treeA),
      ...reviewEnd(3, new Success()),
    ]
    expect(gateOf(reReviewed)).toEqual(Option.some(opId(2)))
    expect(awaitsClose(stateOf(reReviewed))).toBe(true)
    expect(gateOwed(stateOf(reReviewed))).toBe(false)
  })

  it("never stands on changes asked with no findings block", () => {
    const noBlock = [
      ...codexClean,
      ...reviewEnd(2, new ChangesRequested(), Option.none()),
    ]
    expect(gateOf(noBlock)).toEqual(Option.none())
    expect(awaitsClose(stateOf(noBlock))).toBe(false)
  })

  it("is unseated by a correction after it, not by a logged change", () => {
    expect(gateOf([...allOverruled, ...correction(3, 2)])).toEqual(
      Option.none(),
    )
    expect(
      gateOf([...codexPassed, ...loggedChange(1, treeA, changeTree(1))]),
    ).toEqual(Option.some(opId(2)))
  })

  it("is the latest of several standing gate reviews", () => {
    const twice = [
      ...allOverruled,
      ...reviewBatchI(3, 2, codexWhole, treeA),
      ...reviewEnd(3, new Success()),
    ]
    expect(gateOf(twice)).toEqual(Option.some(opId(3)))
  })

  it("is unseated by a back-up past it, to an attempt or to the open", () => {
    expect(gateOf([...codexPassed, ...backUp(toAttempt(1))])).toEqual(
      Option.none(),
    )
    expect(gateOf([...codexPassed, ...backUp(toOpen)])).toEqual(Option.none())
  })
})

/**
 * Asserts that no gate stands at any prefix of `log` from `from` events to
 * the whole log, inside each batch as well as after it (correction 2,
 * finding F6); the prefix's length names a failure.
 */
const noGateAtEachPrefix = (log: ReadonlyArray<ProjectEvent>, from: number) => {
  for (let length = from; length <= log.length; length += 1)
    expect({ length, gate: gateOf(log.slice(0, length)) }).toEqual({
      length,
      gate: Option.none(),
    })
}

describe("a gate review that did not finish usable (C6)", () => {
  const claudePassed = [
    ...codexAsked,
    ...correction(3, 2),
    ...reviewBatchI(4, 3, claudeSince),
    ...reviewEnd(4, new Success()),
  ]

  it("leaves the gate owed at each prefix of a crash and a back-up", () => {
    const crashed = [
      ...claudePassed,
      ...reviewBatchI(5, 4, codexWhole, treeA),
      ...reviewEnd(5, new Crashed({ signal: "SIGKILL" })),
    ]
    expect(gateOwed(stateOf(claudePassed))).toBe(true)
    const backedUp = [...crashed, ...backUp(toAttempt(4))]
    noGateAtEachPrefix(backedUp, claudePassed.length)
    expect(gateOwed(stateOf(backedUp))).toBe(true)
  })

  it("leaves the gate owed at each prefix of a usage-limit stop", () => {
    const limited = [
      ...claudePassed,
      ...reviewBatchI(5, 4, codexWhole, treeA),
      ...reviewEnd(5, new RateLimited({ windows: [] })),
    ]
    const backedUp = [...limited, ...backUp(toAttempt(4))]
    noGateAtEachPrefix(backedUp, claudePassed.length)
    expect(gateOwed(stateOf(backedUp))).toBe(true)
  })

  it("leaves the gate owed after a retry withdraws an owner-ended gate", () => {
    const ended = [
      ...claudePassed,
      ...reviewBatchI(5, 4, codexWhole, treeA),
      launched(5),
      endedByOwner(5),
    ]
    expect(gateOf(ended)).toEqual(Option.none())
    const withdrawn = [...ended, ...retried(5)]
    expect(gateOf(withdrawn)).toEqual(Option.none())
    expect(gateOwed(stateOf(withdrawn))).toBe(true)
  })

  it("keeps a back-up to a passing gate as the standing gate", () => {
    const later = [
      ...allOverruled,
      ...reviewBatchI(3, 2, claudeSince, treeA, treeA),
      ...reviewEnd(3, new Crashed({ signal: "SIGKILL" })),
      ...backUp(toAttempt(2)),
    ]
    expect(gateOf(later)).toEqual(Option.some(opId(2)))
    expect(gateOwed(stateOf(later))).toBe(false)
  })
})
