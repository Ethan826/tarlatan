// More of the dispositions of `tl account`'s section "Findings" (dogfood-53,
// ruling 1; new behavior), through Program's account: an unusable
// correction or review on the current line (fact 5), two reviews with the
// id F1 (7), the first review after a correction cited, and after a
// back-up over both reviews none (11), a record listing one id twice (14),
// and a second record of one review, which no command writes.
// Counterexamples are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  LedgerAnsweredNotReviewed,
  LedgerAnsweredReviewed,
} from "../../src/domain/account-ledger.ts"
import { closed, op } from "../features/account-fixtures.ts"
import { utf8 } from "./account-copy-fixtures.ts"
import {
  findingsOf,
  handoffName,
  overruled,
} from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import {
  backUpTo,
  crashedCorrection,
  crashedReview,
  holding,
  reviewed,
  rowsOf,
} from "./account-ledger-fixtures.ts"
import {
  answersF1,
  builtFor,
  correction3,
  dispositionsOf,
  f1,
  f2,
  review2,
  rowsFor,
  severitiesOf,
} from "./account-ledger-sessions.ts"
import { implemented, repository, trees } from "./account-trees.ts"

/** Correction 3 of review 2 in round 1, as the ledger cites it. */
const cited = { opId: op(3), round: 1 }

describe("tl account's dispositions, further cases", () => {
  // Fact 5. Counterexamples: every correction counted as an answer; a
  // crashed review counted as having seen one.
  it.effect("answers or sees nothing by an unusable correction or review", () =>
    Effect.gen(function* () {
      const crashedFix = crashedCorrection(
        3,
        2,
        trees.implemented,
        trees.reviewed,
        1,
        answersF1,
      )
      expect(
        yield* rowsFor([...implemented, ...review2([f1]), ...crashedFix]),
      ).toEqual([["op-2:F1", "open"]])
      const unmarked = utf8("I crashed.\n")
      const events = [
        ...implemented,
        ...review2([f1]),
        ...correction3(),
        ...crashedReview(4, trees.reviewed, unmarked),
        closed(),
      ]
      const { built } = yield* justifiedOver(events, repository, {
        ...holding(answersF1),
        [handoffName(4)]: unmarked,
      })
      expect(rowsOf(built)).toEqual([["op-2:F1", "answered, not reviewed"]])
    }),
  )

  // Fact 7. Counterexample: findings matched by the short id.
  it.effect("keeps two reviews' F1 apart", () =>
    Effect.map(
      rowsFor([
        ...implemented,
        ...review2([f1]),
        ...correction3(),
        ...reviewed(4, trees.reviewed, [f1]),
      ]),
      (rows) => {
        expect(rows).toEqual([
          ["op-2:F1", "answered, reviewed"],
          ["op-4:F1", "open"],
        ])
      },
    ),
  )

  // Fact 11. Counterexamples: the last review cited; a review no longer on
  // the line.
  it.effect("cites the first review after the correction, on the line", () =>
    Effect.gen(function* () {
      const twice = [
        ...implemented,
        ...review2([f1]),
        ...correction3(),
        ...reviewed(4, trees.reviewed, []),
        ...reviewed(5, trees.reviewed, []),
      ]
      expect(dispositionsOf(yield* builtFor(twice))).toEqual([
        new LedgerAnsweredReviewed({ correction: cited, reviewOpId: op(4) }),
      ])
      const backed = [...twice, ...backUpTo(3, trees.reviewed)]
      expect(dispositionsOf(yield* builtFor(backed))).toEqual([
        new LedgerAnsweredNotReviewed({ correction: cited }),
      ])
    }),
  )

  // Fact 14. Counterexample: one of them dropped.
  it.effect("gives a row to each finding of a record listing an id twice", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        ...review2([f1, { ...f1, severity: "minor" }]),
        ...overruled(2, "F1", 1, "both"),
      ]
      expect(yield* rowsFor(events)).toEqual([
        ["op-2:F1", "overruled"],
        ["op-2:F1", "overruled"],
      ])
      expect(severitiesOf(yield* builtFor(events))).toEqual(["major", "minor"])
    }),
  )

  // Named example: a second `FindingsRecorded` of one review, which no
  // command writes. Counterexample: both records listed, or the first.
  it.effect("reads a review's last record only", () =>
    Effect.map(
      rowsFor([...implemented, ...review2(), findingsOf(2, [f2])]),
      (rows) => {
        expect(rows).toEqual([["op-2:F2", "open"]])
      },
    ),
  )
})
