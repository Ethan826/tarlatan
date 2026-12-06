// The `overrule` rule for a recorded finding and `close --finished` after
// overrules: what it needs, and the reviews and findings it refuses.
import { describe, it, expect } from "@effect/vitest"
import {
  decide,
  ok,
  refusals,
  good,
  lockNotHeld,
  broken,
  reviewing,
  reviewClean,
  wrongState,
  implemented,
  changesAsked,
  drift,
} from "./command-fixtures.ts"
import {
  overrule,
  twoFindings,
  oneOverruled,
  closeFinished,
  bothOverruled,
} from "./command-rulings-fixtures.ts"
import { finished, treeB, treeA } from "./session-fixtures.ts"
import { Crashed } from "../../src/domain/outcomes.ts"
import { recorded } from "./rulings-fixtures.ts"
import {
  FindingNotRecorded,
  FindingOverruledAlready,
  TreeChanged,
} from "../../src/features/command-rules.ts"
import { Option } from "effect"
import { snapshotOf } from "./command-rulings-snapshot.ts"

describe("overrule", () => {
  it(
    "is allowed for a recorded finding " + "of a review that asked for changes",
    () => {
      expect(decide(overrule("F1"), twoFindings)).toEqual(ok)
      expect(decide(overrule("F2"), oneOverruled)).toEqual(ok)
    },
  )

  it("needs the lock and nothing the launches need", () => {
    expect(
      refusals(overrule("F1"), twoFindings, { ...good, lockHeld: false }),
    ).toEqual([lockNotHeld])
    expect(decide(overrule("F1"), twoFindings, broken)).toEqual(ok)
  })

  it(
    "is refused for a crashed review, a Success review and an implement " +
      "awaiting handoff",
    () => {
      const crashed = [
        ...reviewing,
        finished(2, new Crashed({ signal: "SIGKILL" })),
        recorded(2, ["F1"]),
      ]
      const clean = [...reviewClean, recorded(2, [])]
      expect(refusals(overrule("F1"), crashed)).toEqual([wrongState(crashed)])
      expect(refusals(overrule("F1"), clean)).toEqual([wrongState(clean)])
      expect(refusals(overrule("F1"), implemented)).toEqual([
        wrongState(implemented),
      ])
    },
  )

  it("is refused for a finding id the review did not record", () => {
    expect(refusals(overrule("F3"), twoFindings)).toEqual([
      new FindingNotRecorded({ findingId: "F3" }),
    ])
  })

  it(
    "is refused for a review with no FindingsRecorded, as one run before " +
      "dogfood-6",
    () => {
      expect(refusals(overrule("F1"), changesAsked)).toEqual([
        new FindingNotRecorded({ findingId: "F1" }),
      ])
    },
  )

  it("is refused for a finding already overruled", () => {
    expect(refusals(overrule("F1"), oneOverruled)).toEqual([
      new FindingOverruledAlready({ findingId: "F1" }),
    ])
  })
})

describe("close --finished after overrules", () => {
  it(
    "is allowed once both findings of " + "a two-finding review are overruled",
    () => {
      expect(decide(closeFinished, bothOverruled)).toEqual(ok)
    },
  )

  it(
    "is refused after only one of the " + "two is overruled, and before any",
    () => {
      expect(refusals(closeFinished, oneOverruled)).toEqual([
        wrongState(oneOverruled),
      ])
      expect(refusals(closeFinished, twoFindings)).toEqual([
        wrongState(twoFindings),
      ])
    },
  )

  it("still refuses a changed tree once every finding is overruled", () => {
    expect(
      refusals(closeFinished, bothOverruled, snapshotOf(good, treeB)),
    ).toEqual([
      new TreeChanged({ reviewed: Option.some(treeA), current: treeB }),
      drift(treeB),
    ])
  })

  it("is never allowed for an unusable review", () => {
    const crashed = [
      ...reviewing,
      finished(2, new Crashed({ signal: "SIGKILL" })),
    ]
    expect(refusals(closeFinished, crashed)).toEqual([wrongState(crashed)])
  })
})
