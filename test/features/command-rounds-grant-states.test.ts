// `rounds grant` by state: allowed in every open state with no incomplete
// attempt, refused with no session, a closed one, an incomplete attempt or
// Interrupted, and it needs only the lock and is not refused by a moved HEAD.
import { describe, it, expect } from "@effect/vitest"
import {
  allowedIn,
  decide,
  ok,
  implemented,
  twiceCorrected,
  wasRejected,
  refusals,
  wrongState,
  wasClosed,
  implementing,
  interrupted,
  good,
  lockNotHeld,
  broken,
} from "./command-fixtures.ts"
import { grant, withMovedHead } from "./command-rounds-fixtures.ts"
import { opened } from "./session-fixtures.ts"

describe("rounds grant", () => {
  it(
    "is allowed in every open state with no incomplete attempt, and in " +
      "no other",
    () => {
      expect(allowedIn(grant(1))).toEqual([
        "open, no attempt",
        "usable implement",
        "unusable implement",
        "review with changes",
        "clean review",
        "unclassified review",
        "usable correct",
        "rejected",
      ])
    },
  )

  it("is allowed in OpenNoAttempt, AwaitingHandoff and Rejected", () => {
    expect(decide(grant(1), [opened()])).toEqual(ok)
    expect(decide(grant(1), implemented)).toEqual(ok)
    expect(decide(grant(1), twiceCorrected)).toEqual(ok)
    expect(decide(grant(1), wasRejected)).toEqual(ok)
  })

  it(
    "is refused with no session, with an incomplete attempt and when " +
      "Interrupted",
    () => {
      expect(refusals(grant(1), [])).toEqual([wrongState([])])
      expect(refusals(grant(1), wasClosed)).toEqual([wrongState(wasClosed)])
      expect(refusals(grant(1), implementing)).toEqual([
        wrongState(implementing),
      ])
      expect(refusals(grant(1), interrupted)).toEqual([wrongState(interrupted)])
    },
  )

  it("needs the lock and nothing the launches need", () => {
    expect(
      refusals(grant(1), implemented, { ...good, lockHeld: false }),
    ).toEqual([lockNotHeld])
    expect(decide(grant(1), implemented, broken)).toEqual(ok)
  })

  it("is not refused by a moved HEAD", () => {
    expect(decide(grant(1), implemented, withMovedHead(good))).toEqual(ok)
  })
})
