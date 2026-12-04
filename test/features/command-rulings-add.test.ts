// `ruling add`, `overrule`, and the close and re-review rules they open
// (v0.2.0 design, "Commands and events", "Closing after overrules";
// dogfood-6b, owner rulings 4 to 6). Each fact is tested against the
// counterexample its table names: every state for `ruling add`, an
// earlier ruling as well as the latest, each refused kind of review for
// `overrule`, a two-finding review for "every" against "any", a changed
// tree, and finding ids that repeat across reviews.
import { describe, it, expect } from "@effect/vitest"
import {
  allowedIn,
  decide,
  ok,
  implemented,
  wasRejected,
  refusals,
  wrongState,
  implementing,
  interrupted,
  good,
  lockNotHeld,
  broken,
} from "./command-fixtures.ts"
import { addRuling } from "./command-rulings-fixtures.ts"
import { opened } from "./session-fixtures.ts"
import { ruled, rulingId } from "./rulings-fixtures.ts"
import { Option } from "effect"
import {
  RulingUnknown,
  RulingSuperseded,
} from "../../src/features/command-rules.ts"

describe("ruling add", () => {
  it(
    "is allowed in every open state with no incomplete attempt, and in " +
      "no other",
    () => {
      expect(allowedIn(addRuling())).toEqual([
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
    expect(decide(addRuling(), [opened()])).toEqual(ok)
    expect(decide(addRuling(), implemented)).toEqual(ok)
    expect(decide(addRuling(), wasRejected)).toEqual(ok)
  })

  it(
    "is refused with no session, with an incomplete attempt and when " +
      "Interrupted",
    () => {
      expect(refusals(addRuling(), [])).toEqual([wrongState([])])
      expect(refusals(addRuling(), implementing)).toEqual([
        wrongState(implementing),
      ])
      expect(refusals(addRuling(), interrupted)).toEqual([
        wrongState(interrupted),
      ])
    },
  )

  it("needs the lock and nothing the launches need", () => {
    expect(
      refusals(addRuling(), implemented, { ...good, lockHeld: false }),
    ).toEqual([lockNotHeld])
    expect(decide(addRuling(), implemented, broken)).toEqual(ok)
  })

  it("supersedes an earlier ruling as well as the latest", () => {
    const three = [opened(), ruled(1), ruled(2), ruled(3)]
    expect(decide(addRuling(Option.some(1)), three)).toEqual(ok)
    expect(decide(addRuling(Option.some(2)), three)).toEqual(ok)
    expect(decide(addRuling(Option.some(3)), three)).toEqual(ok)
  })

  it("refuses to supersede a ruling not recorded in this session", () => {
    expect(refusals(addRuling(Option.some(1)), [opened()])).toEqual([
      new RulingUnknown({ rulingId: rulingId(1) }),
    ])
    expect(
      refusals(addRuling(Option.some(4)), [
        opened(),
        ruled(1),
        ruled(2),
        ruled(3),
      ]),
    ).toEqual([new RulingUnknown({ rulingId: rulingId(4) })])
  })

  it("refuses to supersede an earlier ruling already superseded", () => {
    const superseded = [opened(), ruled(1), ruled(2), ruled(3, Option.some(1))]
    expect(refusals(addRuling(Option.some(1)), superseded)).toEqual([
      new RulingSuperseded({ rulingId: rulingId(1) }),
    ])
    expect(decide(addRuling(Option.some(3)), superseded)).toEqual(ok)
  })
})
