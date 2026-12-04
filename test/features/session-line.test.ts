// The session's line (v0.2.0 design, "The session's line"; dogfood-8b
// owner rulings 3 and 4). A property test runs generated owner actions,
// each chosen among those a separately written reference model allows
// (session-line-model.ts), and after every action compares the line and
// the fold with the model. Claim C5 is checked over the same sequences
// without the model, and the second review's findings 1, 2, 3, 5, 7 and 8
// are named cases, each with the counterexample its row names.
import { describe, it, expect } from "@effect/vitest"
import { Effect, Option } from "effect"
import { backUp, toAttempt, reviewTree, toOpen } from "./line-requests.ts"
import { attempt, askedFinding, reReviewBatchI, ended } from "./line-batches.ts"
import { type Revision } from "../../src/domain/ids.ts"
import { good, decide, ok, refusals } from "./command-fixtures.ts"
import {
  Correct,
  Review,
  SessionClose,
  CloseKinds,
} from "../../src/domain/session.ts"
import {
  TreeChanged,
  CorrectionsExhausted,
} from "../../src/features/command-rules.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  Success,
  ChangesRequested,
  Unclassified,
  Crashed,
} from "../../src/domain/outcomes.ts"
import { supersededAttempts } from "../../src/features/session-line-walk.ts"
import { backUpTargets } from "../../src/features/session-line-targets.ts"
import { opId } from "./session-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import {
  checkedRun,
  choicesArbitrary,
  runs,
  seed,
} from "./session-line-launch-checks.ts"
import {
  coverageOfFixedRun,
  firstReview,
  missingFrom,
  secondReview,
  thirdReview,
} from "./session-line-property-run.ts"
import { lineIn, sessionIn } from "./session-line-steps.ts"

describe("the session line against a reference model", () => {
  it.prop(
    "matches the model's parents, position, lines, corrections, " +
      "reviewed tree, targets, state and hold after every action",
    { choices: choicesArbitrary },
    ({ choices }) => checkedRun(choices),
    { arbitrary: { runs, seed } },
  )

  // A property over sequences that never reach a correction, a retry of
  // one or a back-up past one would pass without testing them (task
  // review finding F1); this test regenerates the property's sequences
  // itself, so it holds when run alone (finding F5).
  it.effect(
    "covers, over the property's fixed run, every kind of action in Coverage",
    () =>
      Effect.map(coverageOfFixedRun, ({ result, covered }) => {
        expect(result).toEqual({ _tag: "Passed", runs, discards: 0 })
        expect(missingFrom(covered)).toEqual([])
      }),
  )
})

describe("the line's named cases (second review)", () => {
  it(
    "finding 1: a back-up to an earlier review sets the reviewed tree to " +
      "that review's, and correct is decided on it",
    () => {
      const log = [...secondReview, ...backUp(toAttempt(2))]
      expect(reviewTree(2)).not.toEqual(reviewTree(4))
      expect(sessionIn(secondReview).reviewedTree).toEqual(
        Option.some(reviewTree(4)),
      )
      expect(sessionIn(log).reviewedTree).toEqual(Option.some(reviewTree(2)))
      const on = (tree: Revision) => ({
        ...good,
        snapshot: Option.some({ tree, passedRawChecks: true }),
      })
      expect(decide(new Correct(), log, on(reviewTree(2)))).toEqual(ok)
      expect(refusals(new Correct(), log, on(reviewTree(4)))).toEqual([
        new TreeChanged({
          reviewed: Option.some(reviewTree(2)),
          current: reviewTree(4),
        }),
      ])
    },
  )

  it(
    "finding 2: a superseded attempt is not a target after the line " +
      "branches",
    () => {
      const branched = [
        ...secondReview,
        ...backUp(toAttempt(2)),
        ...attempt(5, Roles.Corrector, Option.some(2), new Success()),
        ...attempt(6, Roles.Reviewer, Option.some(5), new ChangesRequested()),
      ]
      const line = lineIn(branched)
      expect(supersededAttempts(line)).toEqual([opId(3), opId(4)])
      expect(backUpTargets(line)).toEqual([
        toOpen,
        toAttempt(1),
        toAttempt(2),
        toAttempt(5),
        toAttempt(6),
      ])
    },
  )

  it(
    "finding 3: with mixed keep-count, the first back-up that supersedes " +
      "a correction decides its count",
    () => {
      const keepThenRefund = [
        ...thirdReview,
        ...backUp(toAttempt(4), true),
        ...backUp(toAttempt(2), false),
      ]
      const refundThenKeep = [
        ...thirdReview,
        ...backUp(toAttempt(4), false),
        ...backUp(toAttempt(2), true),
      ]
      expect(
        sessionIn([...thirdReview, ...backUp(toAttempt(4), true)]).corrections,
      ).toBe(2)
      expect(sessionIn(keepThenRefund).corrections).toBe(1)
      expect(sessionIn(refundThenKeep).corrections).toBe(1)
      expect(lineIn(keepThenRefund).keptCounted).toEqual([opId(5)])
      expect(lineIn(refundThenKeep).keptCounted).toEqual([opId(3)])
    },
  )

  it(
    "finding 5: close --finished after overrules is refused for an " +
      "unusable review, and allowed back on the overruled one",
    () => {
      const overruledReview = [...firstReview, ...overruled(2, askedFinding, 1)]
      const onTree = {
        ...good,
        snapshot: Option.some({ tree: reviewTree(2), passedRawChecks: true }),
      }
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
        decide(finish, [...unusable, ...backUp(toAttempt(2))], onTree),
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
      const backedUp = [...atLimit, ...backUp(toAttempt(4), true)]
      expect(sessionIn(backedUp).corrections).toBe(2)
      expect(refusals(unconverged, backedUp)).toMatchObject([
        { _tag: "WrongState" },
      ])
      const onTree = {
        ...good,
        snapshot: Option.some({ tree: reviewTree(4), passedRawChecks: true }),
      }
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

  it(
    "finding 8: the targets are the usable finished attempts on the " +
      "current line and the open, never an unusable or superseded one",
    () => {
      const crashed = [
        ...firstReview,
        ...attempt(
          3,
          Roles.Corrector,
          Option.some(2),
          new Crashed({ signal: "SIGKILL" }),
        ),
      ]
      expect(backUpTargets(lineIn(crashed))).toEqual([
        toOpen,
        toAttempt(1),
        toAttempt(2),
      ])
      const again = [
        ...crashed,
        ...backUp(toAttempt(2)),
        ...attempt(4, Roles.Corrector, Option.some(2), new Success()),
      ]
      expect(backUpTargets(lineIn(again))).toEqual([
        toOpen,
        toAttempt(1),
        toAttempt(2),
        toAttempt(4),
      ])
    },
  )
})
