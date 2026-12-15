// Each change's kept tree pairs with exactly one `ChangeRecorded`, the
// next tree event after it, of the same operation and with its `to` equal
// to the kept tree (owner ruling R11, re-gate mxnw35x3-77oa45 F1; new
// behavior). A second record for one kept tree and a record with no kept
// tree of its own stop the walk at that record with ChangeNotKept; a record
// whose `to` differs from the kept tree stops it at the kept tree with
// ChangeSnapshotUnmatched. The rows before the stop stand, and each change
// row's note is its own record's, at the row's log position. A well-formed
// pair is unchanged (regression guard). Counterexamples: a kept tree
// consumed twice; a record's `to` never compared; the last record's note
// for an operation attached to an earlier row.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  ChangeJustified,
  NotJustified,
  TaskJustified,
} from "../../src/domain/account-justification.ts"
import {
  AccountRowKinds,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  atChange,
  changeRecord,
  closed,
  op,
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

/** The justifications of `before`'s rows. */
const beforeJustified = [
  new NotJustified(),
  new TaskJustified({
    taskPath: "/state/task.md",
    taskSha256: Sha256.make("d".repeat(64)),
    priorWork: ["wip.txt"],
  }),
]

/** The account of `events`, with the reason and place it stopped. */
const walked = (events: Parameters<typeof accountOver>[0]) =>
  Effect.map(accountOver(events, repository), (account) => ({
    account,
    rows: rowsOf(account),
    stop: stopOf(account),
  }))

describe("tl account's change pairs", () => {
  it.effect("stops at a second record of one kept tree", () =>
    Effect.gen(function* () {
      const { account, rows, stop } = yield* walked([
        ...implemented,
        atChange(2, trees.reviewed),
        changeRecord(2, trees.implemented, trees.reviewed, "first note"),
        changeRecord(2, trees.reviewed, trees.reviewed, "second note"),
        closed(),
      ])
      expect(rows).toEqual([...before, [AccountRowKinds.Change, 8, op(2)]])
      expect(stop).toEqual([UnsupportedReasons.ChangeNotKept, at(9, 2)])
      expect(account.justifications).toEqual([
        ...beforeJustified,
        new ChangeJustified({ note: "first note", named: [] }),
      ])
      expect(account.finalTree).toEqual(Option.none())
      expect(account.complete).toBe(false)
    }),
  )

  it.effect("stops at a kept tree whose record names another to", () =>
    Effect.gen(function* () {
      const { account, rows, stop } = yield* walked([
        ...implemented,
        atChange(2, trees.reviewed),
        changeRecord(2, trees.implemented, trees.changed),
        closed(),
      ])
      expect(rows).toEqual(before)
      expect(stop).toEqual([
        UnsupportedReasons.ChangeSnapshotUnmatched,
        at(7, 2),
      ])
      expect(account.complete).toBe(false)
    }),
  )

  it.effect("stops at a record with no kept tree of its own", () =>
    Effect.gen(function* () {
      const alone = yield* walked([
        ...implemented,
        changeRecord(2, trees.implemented, trees.reviewed),
        closed(),
      ])
      expect(alone.rows).toEqual(before)
      expect(alone.stop).toEqual([UnsupportedReasons.ChangeNotKept, at(7, 2)])
      const later = yield* walked([
        ...implemented,
        atChange(2, trees.reviewed),
        changeRecord(2, trees.implemented, trees.reviewed),
        changeRecord(3, trees.reviewed, trees.changed),
        closed(),
      ])
      expect(later.rows).toEqual([
        ...before,
        [AccountRowKinds.Change, 8, op(2)],
      ])
      expect(later.stop).toEqual([UnsupportedReasons.ChangeNotKept, at(9, 3)])
    }),
  )

  it.effect("takes two well-formed pairs, each with its own note", () =>
    Effect.gen(function* () {
      const { account, rows, stop } = yield* walked([
        ...implemented,
        atChange(2, trees.reviewed),
        changeRecord(2, trees.implemented, trees.reviewed, "first note"),
        atChange(3, trees.changed),
        changeRecord(3, trees.reviewed, trees.changed, "second note"),
        closed(),
      ])
      expect(rows).toEqual([
        ...before,
        [AccountRowKinds.Change, 8, op(2)],
        [AccountRowKinds.Change, 10, op(3)],
      ])
      expect(stop).toBeNull()
      expect(account.justifications).toEqual([
        ...beforeJustified,
        new ChangeJustified({ note: "first note", named: [] }),
        new ChangeJustified({ note: "second note", named: [] }),
      ])
      expect(account.complete).toBe(true)
    }),
  )
})
