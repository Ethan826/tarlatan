// What `tl account`'s section "Findings" reads of copies and of a session
// past its walk (dogfood-53, rulings 1, 2 and 6; new behavior), through
// Program's account: a free-form copy and a missing one (fact 8); a retry,
// after which the walk stops and the ledger does not, so a finding raised
// and answered after it is listed (12); and a review
// from before `FindingsRecorded`, read by its handoff's block (13).
// Counterexamples are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { accountWith } from "../../src/features/account-rebuilt.ts"
import { renderAccount } from "../../src/format/account.ts"
import { unreadableReasons } from "../../src/program/account-handoff.ts"
import {
  atStart,
  closed,
  endedByOwner,
  intent,
  retryRequested,
  stepRetried,
} from "../features/account-fixtures.ts"
import { digestOf, utf8 } from "./account-copy-fixtures.ts"
import {
  approved,
  correction,
  overruled,
  stoppedHandoff,
} from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { accountBefore } from "./account-ledger-before.ts"
import {
  answering,
  holding,
  legacyReview,
  printedBoth,
  reviewed,
  rowsOf,
  withHandoff,
} from "./account-ledger-fixtures.ts"
import { f1, f2 } from "./account-ledger-sessions.ts"
import { implemented, repository, trees } from "./account-trees.ts"

describe("tl account's findings past the justification", () => {
  // Fact 8. Counterexamples: a guess in either direction; only one of the
  // two handled.
  it.effect("attributes nothing to a free-form or a missing copy", () =>
    Effect.gen(function* () {
      const freeForm = utf8("Fixed everything.\n")
      const events = [
        ...implemented,
        ...reviewed(2, trees.implemented, [f1, f2]),
        ...overruled(2, "F2", 1, "not needed"),
        ...correction(3, 2, trees.implemented, trees.reviewed, 1, freeForm),
        closed(),
      ]
      const expected = [
        ["op-2:F1", "not attributable"],
        ["op-2:F2", "overruled"],
      ]
      const found = yield* justifiedOver(events, repository, holding(freeForm))
      expect(rowsOf(found.built)).toEqual(expected)
      expect(found.built.complete).toBe(true)
      const missing = yield* justifiedOver(events, repository, {})
      expect(rowsOf(missing.built)).toEqual(expected)
      expect(missing.built.complete).toBe(false)
      const out = yield* printedBoth(missing.built)
      expect(out.text.status).toBe(incompleteAccountStatus)
      expect(out.text.text).toContain(
        "- finding op-2:F1 (major), path `review.txt`: not attributable, " +
          "by correction 1 (op op-3)",
      )
    }),
  )

  // Fact 12. Counterexample: a ledger that ends where the tree walk ends.
  it.effect("keeps the stop after a retry, and lists what follows it", () =>
    Effect.gen(function* () {
      const copy = answering(2, [f1])
      const events = [
        ...implemented,
        ...reviewed(2, trees.implemented, [f1]),
        approved(2, trees.implemented, Option.some(digestOf(copy))),
        intent(3, Roles.Corrector, 1),
        atStart(3, trees.implemented),
        endedByOwner(3),
        retryRequested(3, trees.implemented),
        stepRetried(3),
        ...correction(4, 2, trees.implemented, trees.reviewed, 1, copy),
        ...reviewed(5, trees.reviewed, []),
        closed(),
      ]
      const { built } = yield* justifiedOver(events, repository, holding(copy))
      expect(rowsOf(built)).toEqual([["op-2:F1", "answered, reviewed"]])
      const before = yield* accountBefore(events, repository, holding(copy))
      expect(Option.isSome(before.stop)).toBe(true)
      expect(accountWith(built, { findings: [] })).toEqual(before)
    }),
  )

  // Fact 12, a finding raised and answered after the retry. Counterexample:
  // reviews found only up to where the tree walk stops.
  it.effect("lists a finding raised and answered after a retry", () =>
    Effect.gen(function* () {
      const copy = answering(4, [f2])
      const events = [
        ...implemented,
        ...reviewed(2, trees.implemented, [f1]),
        intent(3, Roles.Corrector, 1),
        atStart(3, trees.implemented),
        endedByOwner(3),
        retryRequested(3, trees.implemented),
        stepRetried(3),
        ...reviewed(4, trees.implemented, [f2]),
        ...correction(5, 4, trees.implemented, trees.reviewed, 1, copy),
        closed(),
      ]
      const { built } = yield* justifiedOver(events, repository, holding(copy))
      expect(rowsOf(built)).toEqual([
        ["op-2:F1", "open"],
        ["op-4:F2", "answered, not reviewed"],
      ])
      expect(renderAccount(built)).toContain(
        "- finding op-4:F2 (minor), path `a.txt`: answered, not reviewed, " +
          "by correction 1 (op op-5)",
      )
      const before = yield* accountBefore(events, repository, holding(copy))
      expect(Option.isSome(before.stop)).toBe(true)
      expect(accountWith(built, { findings: [] })).toEqual(before)
    }),
  )

  // Fact 13. Counterexample: the oldest reviews left out in silence.
  it.effect("reads a review from before FindingsRecorded by its block", () =>
    Effect.gen(function* () {
      const handoff = stoppedHandoff([f1, f2], "Done.")
      const copy = answering(2, [f1])
      const events = [
        ...implemented,
        ...legacyReview(2, trees.implemented, handoff),
        ...correction(3, 2, trees.implemented, trees.reviewed, 1, copy),
        closed(),
      ]
      const read = yield* justifiedOver(events, repository, {
        ...holding(copy),
        ...withHandoff(2, handoff),
      })
      expect(rowsOf(read.built)).toEqual([
        ["op-2:F1", "answered, not reviewed"],
        ["op-2:F2", "open"],
      ])
      const changed = yield* justifiedOver(events, repository, {
        ...holding(copy),
        ...withHandoff(2, utf8("altered\n")),
      })
      expect(rowsOf(changed.built)).toEqual([
        ["op-2", "findings unreadable", unreadableReasons.changed],
      ])
      expect(changed.built.complete).toBe(false)
    }),
  )
})
