// The second review's findings 5 and 7 on the session's line, split from
// session-line.test.ts (its full header is there): `close --finished` after
// overrules and after a back-up to an earlier review at the limit. Since
// dogfood-22 each log keeps the tree the rules compare as the session's
// current tree, so the cases judge the line alone, never a drift.
import { describe, it, expect } from "@effect/vitest"
import { Option } from "effect"
import { backUpOn, toAttempt, reviewTree } from "./line-requests.ts"
import { attempt, askedFinding, reReviewBatchI, ended } from "./line-batches.ts"
import { keptAtEnd } from "./line-kept-trees.ts"
import { good, decide, ok, observed, refusals } from "./command-fixtures.ts"
import {
  Correct,
  Review,
  SessionClose,
  CloseKinds,
} from "../../src/domain/session.ts"
import { CorrectionsExhausted } from "../../src/features/command-rules.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  Success,
  ChangesRequested,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { overruled } from "./rulings-fixtures.ts"
import { firstReview, secondReview } from "./session-line-property-run.ts"
import { sessionIn } from "./session-line-steps.ts"

describe("the line's named close cases (second review)", () => {
  it(
    "finding 5: close --finished after overrules is refused for an " +
      "unusable review, and allowed back on the overruled one",
    () => {
      // The implementation's end kept on the tree review 2 was handed, so
      // the session's current tree is that tree (dogfood-22).
      const overruledReview = [
        ...firstReview,
        keptAtEnd(1, reviewTree(2)),
        ...overruled(2, askedFinding, 1),
      ]
      const onTree = { ...good, snapshot: observed(reviewTree(2)) }
      // The review runs again on the reviewed tree, as the rules require
      // after an overrule, so the close below is refused for the unusable
      // review alone, never for a changed tree.
      expect(decide(new Review(), overruledReview, onTree)).toEqual(ok)
      const unusable = [
        ...overruledReview,
        ...reReviewBatchI(3, 2),
        ...ended(3, Roles.Reviewer, new Unclassified()),
      ]
      expect(sessionIn(unusable).reviewedTree).toEqual(
        Option.some(reviewTree(2)),
      )
      const finish = new SessionClose({ how: CloseKinds.Finished })
      expect(refusals(finish, unusable, onTree)).toMatchObject([
        { _tag: "WrongState" },
      ])
      expect(
        decide(
          finish,
          [...unusable, ...backUpOn(toAttempt(2), reviewTree(2))],
          onTree,
        ),
      ).toEqual(ok)
    },
  )

  it(
    "finding 7: after a back-up to an earlier review at the limit, the " +
      "close and correct are decided on that review",
    () => {
      const overruledFirst = [...secondReview, ...overruled(4, askedFinding, 1)]
      const atLimit = [
        ...overruledFirst,
        ...attempt(5, Roles.Corrector, Option.some(4), new Success()),
        ...attempt(6, Roles.Reviewer, Option.some(5), new ChangesRequested()),
      ]
      const unconverged = new SessionClose({ how: CloseKinds.Unconverged })
      expect(decide(unconverged, atLimit)).toEqual(ok)
      const backedUp = [
        ...atLimit,
        ...backUpOn(toAttempt(4), reviewTree(4), true),
      ]
      expect(sessionIn(backedUp).corrections).toBe(2)
      expect(refusals(unconverged, backedUp)).toMatchObject([
        { _tag: "WrongState" },
      ])
      const onTree = { ...good, snapshot: observed(reviewTree(4)) }
      expect(refusals(new Correct(), backedUp, onTree)).toEqual([
        new CorrectionsExhausted({ corrections: 2, limit: 2 }),
      ])
      expect(
        decide(
          new SessionClose({ how: CloseKinds.Finished }),
          backedUp,
          onTree,
        ),
      ).toEqual(ok)
    },
  )
})
