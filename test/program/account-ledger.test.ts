// `tl account`'s section "Findings" gives each finding the first
// disposition that applies (dogfood-53, ruling 1; new behavior), through
// Program's account over a made-up repository and state directory: an
// overruled finding with no correction (fact 1), a correction that answers
// one finding and leaves out another, before and after the next review
// (2), and a back-up past a review (3) or a correction (4). The other
// facts of ruling 1 are in account-ledger-cases.test.ts. Counterexamples
// are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  LedgerAnsweredReviewed,
  LedgerFinding,
  LedgerOverruled,
} from "../../src/domain/account-ledger.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { renderAccount } from "../../src/format/account.ts"
import { closed, op } from "../features/account-fixtures.ts"
import { overruled } from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { accountBefore } from "./account-ledger-before.ts"
import { backUpTo, reviewed } from "./account-ledger-fixtures.ts"
import {
  builtFor,
  correction3,
  dispositionsOf,
  f1,
  review2,
  rowsFor,
} from "./account-ledger-sessions.ts"
import { implemented, repository, trees } from "./account-trees.ts"

/** Fact 1's finding, overruled as R1. */
const overruledF1 = new LedgerFinding({
  qualifiedId: "op-2:F1",
  reviewOpId: op(2),
  findingId: "F1",
  severity: "major",
  path: Option.some("review.txt"),
  disposition: new LedgerOverruled({
    overrule: {
      rulingId: RulingId.make("R1"),
      ruling: "out of scope",
      note: "note on F1",
    },
  }),
})

describe("tl account's dispositions", () => {
  // Fact 1. Counterexample: today's account, which leaves it out.
  it.effect("lists an overruled finding no correction followed", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        ...review2([f1]),
        ...overruled(2, "F1", 1, "out of scope"),
        closed(),
      ]
      const { built } = yield* justifiedOver(events, repository, {})
      expect(built.findings).toEqual([overruledF1])
      expect(renderAccount(built)).toContain(
        "- finding op-2:F1 (major), path `review.txt`: overruled, " +
          "ruling R1: out of scope; note: note on F1",
      )
      const before = yield* accountBefore(events, repository, {})
      expect(renderAccount(before)).not.toContain("op-2:F1")
    }),
  )

  // Fact 2. Counterexamples: the whole review counted as answered; a
  // review clearing what no copy answered.
  it.effect("answers only what the copy answers, then sees it reviewed", () =>
    Effect.gen(function* () {
      const corrected = [...implemented, ...review2(), ...correction3()]
      expect(yield* rowsFor(corrected)).toEqual([
        ["op-2:F1", "answered, not reviewed"],
        ["op-2:F2", "open"],
      ])
      const seen = [...corrected, ...reviewed(4, trees.reviewed, [])]
      expect(yield* rowsFor(seen)).toEqual([
        ["op-2:F1", "answered, reviewed"],
        ["op-2:F2", "open"],
      ])
      expect(dispositionsOf(yield* builtFor(seen))[0]).toEqual(
        new LedgerAnsweredReviewed({
          correction: { opId: op(3), round: 1 },
          reviewOpId: op(4),
        }),
      )
    }),
  )

  // Fact 3. Counterexamples: superseded findings dropped; the order of the
  // table changed.
  it.effect("supersedes a review backed up past, keeping its overrule", () =>
    Effect.map(
      rowsFor([
        ...implemented,
        ...review2(),
        ...overruled(2, "F2", 1, "not needed"),
        ...backUpTo(1, trees.implemented),
      ]),
      (rows) => {
        expect(rows).toEqual([
          ["op-2:F1", "superseded"],
          ["op-2:F2", "overruled"],
        ])
      },
    ),
  )

  // Fact 4. Counterexample: an answer that outlives its correction.
  it.effect("answers nothing by a correction a back-up removed", () =>
    Effect.map(
      rowsFor([
        ...implemented,
        ...review2([f1]),
        ...correction3(),
        ...backUpTo(2, trees.implemented),
      ]),
      (rows) => {
        expect(rows).toEqual([["op-2:F1", "open"]])
      },
    ),
  )
})
