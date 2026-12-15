// The tree event the walk awaits is matched by operation (dogfood-40b1
// review mxml0ey0-tof2hb F1, re-gate mxmniwkq-g2b3o1 F1; carried to
// dogfood-40b2). A change's kept tree must be followed by its own
// `ChangeRecorded`: one followed by another event, by another operation's
// record, or by nothing stops the walk at the kept tree, with the rows
// before it and the stop's reason, never passed over unread (new
// behavior). While one attempt's start or end tree is awaited, another
// attempt's kept tree does not stand in for it: the walk stops at the
// awaiting event (regression guard, f1-adjacency). Counterexamples: an
// unmatched change snapshot cached and passed; a wrong operation's record
// or tree consumed; the stop placed elsewhere or rows past it kept.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  AccountRowKinds,
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  atChange,
  atEnd,
  atStart,
  attempt,
  changeRecord,
  closed,
  finish,
  intent,
  kept,
  op,
  otherDigest,
} from "../features/account-fixtures.ts"
import { accountOver } from "./account-fake-git.ts"
import {
  at,
  implemented,
  repository,
  rowsOf,
  stopOf,
  trees,
} from "./account-trees.ts"

/** The rows before every stop here: the open and the implementer. */
const before = [
  [AccountRowKinds.PresentAtOpen, 2, null],
  [AccountRowKinds.Implementer, 6, op(1)],
]

/** A change's tree kept at 7, then what follows it in each case. */
const unmatchedChanges = [
  [...implemented, atChange(2, trees.reviewed)],
  [
    ...implemented,
    atChange(2, trees.reviewed),
    ...attempt(3, Roles.Reviewer, trees.reviewed, trees.reviewed),
    closed(),
  ],
  [
    ...implemented,
    atChange(2, trees.reviewed),
    changeRecord(3, trees.implemented, trees.reviewed),
    closed(),
  ],
]

/** Change 2's tree kept at 7 under other exclude rules. */
const changeUnderOtherRules = kept(
  new KeptAtChange({ opId: op(2) }),
  trees.reviewed,
  otherDigest,
)

/** That tree, then nothing, or another operation's record. */
const unmatchedOtherRules = [
  [...implemented, changeUnderOtherRules],
  [
    ...implemented,
    changeUnderOtherRules,
    changeRecord(3, trees.implemented, trees.reviewed),
    closed(),
  ],
]

/** Attempt 2's start awaited at 7 while attempt 3's is kept at 8. */
const startInterleaved = [
  ...implemented,
  intent(2, Roles.Reviewer),
  atStart(3, trees.implemented),
  closed(),
]

/**
 * Attempts 2 and 3 started (7-10); attempt 2's end awaited at 11 while
 * attempt 3's end is kept at 12.
 */
const endInterleaved = [
  ...implemented,
  intent(2, Roles.Reviewer),
  atStart(2, trees.implemented),
  intent(3, Roles.Reviewer),
  atStart(3, trees.implemented),
  finish(2),
  atEnd(3, trees.implemented),
  closed(),
]

describe("tl account's awaited tree events", () => {
  it.effect("stops at a change's tree no record of its own follows", () =>
    Effect.gen(function* () {
      for (const events of unmatchedChanges) {
        const account = yield* accountOver(events, repository)
        expect(rowsOf(account)).toEqual(before)
        expect(stopOf(account)).toEqual([
          UnsupportedReasons.ChangeSnapshotUnmatched,
          at(7, 2),
        ])
        expect(account.selfCheck).toBe(SelfCheckResults.NotRun)
        expect(account.finalTree).toEqual(Option.none())
        expect(account.complete).toBe(false)
      }
    }),
  )

  it.effect("takes a change's tree followed by its own record", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        atChange(2, trees.reviewed),
        changeRecord(2, trees.implemented, trees.reviewed),
        closed(),
      ]
      const account = yield* accountOver(events, repository)
      expect(rowsOf(account)).toEqual([
        ...before,
        [AccountRowKinds.Change, 8, op(2)],
      ])
      expect(account.complete).toBe(true)
    }),
  )

  // Review mxnbusg2-bevhyn F8 (new behavior): a change's tree kept under
  // other exclude rules gives its exclude-rules row only once its own
  // record matches it, so a walk that stops at the unmatched tree keeps no
  // row from that event. Counterexample: the row emitted at the kept tree,
  // before the match, and retained past the stop.
  it.effect("keeps no exclude row of a change's unmatched tree", () =>
    Effect.gen(function* () {
      for (const events of unmatchedOtherRules) {
        const account = yield* accountOver(events, repository)
        expect(rowsOf(account)).toEqual(before)
        expect(stopOf(account)).toEqual([
          UnsupportedReasons.ChangeSnapshotUnmatched,
          at(7, 2),
        ])
      }
      const matched = yield* accountOver(
        [
          ...implemented,
          changeUnderOtherRules,
          changeRecord(2, trees.implemented, trees.reviewed),
          closed(),
        ],
        repository,
      )
      expect(rowsOf(matched)).toEqual([
        ...before,
        [AccountRowKinds.ExcludeRules, 7, null],
        [AccountRowKinds.Change, 8, op(2)],
      ])
      expect(stopOf(matched)).toBeNull()
    }),
  )

  it.effect("lets no other attempt's tree stand in for the awaited one", () =>
    Effect.gen(function* () {
      const started = yield* accountOver(startInterleaved, repository)
      expect(rowsOf(started)).toEqual(before)
      expect(stopOf(started)).toEqual([
        UnsupportedReasons.StartNotKept,
        at(7, 2),
      ])
      const ended = yield* accountOver(endInterleaved, repository)
      expect(rowsOf(ended)).toEqual(before)
      expect(stopOf(ended)).toEqual([UnsupportedReasons.EndNotKept, at(11, 2)])
    }),
  )
})
