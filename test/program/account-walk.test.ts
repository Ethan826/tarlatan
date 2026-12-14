// `tl account`'s walk over a constructed session (dogfood-40b1 ruling 2;
// new behavior): one chain of the session's tree events in log order, each
// row the difference of two consecutive trees, labeled by the event that
// made the later one, with a gap row where a link's start is not the
// chain's tree, a link that changed no path left out, and a self-check
// that the rows compose to the base-to-final diff. Counterexamples: each
// step's own start and end used as rows with no gap; rows compared by
// count; a change's recorded `from` trusted, or a gap invented before it.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  AccountRowKinds,
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  atStart,
  attempt,
  base,
  change,
  closed,
  finish,
  intent,
  op,
} from "../features/account-fixtures.ts"
import { accountOver } from "./account-fake-git.ts"
import {
  at,
  constructed,
  implemented,
  linkTreesOf,
  pathRowsOf,
  repository,
  roundsOf,
  rowsOf,
  stopOf,
  trees,
} from "./account-trees.ts"

describe("tl account's walk", () => {
  it.effect("gives each row of the constructed session, in order, by op", () =>
    Effect.gen(function* () {
      const account = yield* accountOver(constructed, repository)
      expect(rowsOf(account)).toEqual([
        [AccountRowKinds.PresentAtOpen, 2, null],
        [AccountRowKinds.Implementer, 6, op(1)],
        [AccountRowKinds.Review, 10, op(2)],
        [AccountRowKinds.Change, 12, op(3)],
        [AccountRowKinds.Correction, 16, op(4)],
        [AccountRowKinds.Unlogged, 18, op(5)],
      ])
      expect(linkTreesOf(account)).toEqual([
        [base, trees.open],
        [trees.open, trees.implemented],
        [trees.implemented, trees.reviewed],
        [trees.reviewed, trees.changed],
        [trees.changed, trees.corrected],
        [trees.corrected, trees.gap],
      ])
      expect(account.selfCheck).toBe(SelfCheckResults.Passed)
      expect(account.mismatches).toEqual([])
      expect(account.complete).toBe(true)
      expect(account.finalTree).toEqual(Option.some(trees.gap))
      expect(account.sessionOpen).toBe(false)
      expect(stopOf(account)).toBeNull()
    }),
  )

  it.effect("names a correction's round and lists each path's rows", () =>
    Effect.gen(function* () {
      const account = yield* accountOver(constructed, repository)
      expect(roundsOf(account)).toEqual([null, null, null, null, 1, null])
      expect(pathRowsOf(account)).toEqual([
        ["a.txt", [1, 3]],
        ["b.txt", [4]],
        ["c.txt", [5]],
        ["review.txt", [2]],
        ["wip.txt", [0]],
      ])
    }),
  )

  it.effect("stops at a change recorded from another tree, no gap row", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        ...attempt(2, Roles.Reviewer, trees.implemented, trees.reviewed),
        ...change(3, trees.implemented, trees.changed),
        closed(),
      ]
      const account = yield* accountOver(events, repository)
      expect(rowsOf(account)).toEqual([
        [AccountRowKinds.PresentAtOpen, 2, null],
        [AccountRowKinds.Implementer, 6, op(1)],
        [AccountRowKinds.Review, 10, op(2)],
      ])
      expect(stopOf(account)).toEqual([
        UnsupportedReasons.ChangeFromAnotherTree,
        at(12, 3),
      ])
      expect(account.selfCheck).toBe(SelfCheckResults.NotRun)
      expect(account.complete).toBe(false)
      expect(account.finalTree).toEqual(Option.none())
    }),
  )

  it.effect("stops at an intent or a finish whose kept tree never came", () =>
    Effect.gen(function* () {
      const later = attempt(3, Roles.Implementer, trees.implemented, base)
      const noStart = [...implemented, intent(2, Roles.Reviewer), ...later]
      const noEnd = [
        ...implemented,
        intent(2, Roles.Reviewer),
        atStart(2, trees.implemented),
        finish(2),
        ...later,
      ]
      const kept = [
        [AccountRowKinds.PresentAtOpen, 2, null],
        [AccountRowKinds.Implementer, 6, op(1)],
      ]
      const started = yield* accountOver(noStart, repository)
      expect(rowsOf(started)).toEqual(kept)
      expect(stopOf(started)).toEqual([
        UnsupportedReasons.StartNotKept,
        at(7, 2),
      ])
      const ended = yield* accountOver(noEnd, repository)
      expect(rowsOf(ended)).toEqual(kept)
      expect(stopOf(ended)).toEqual([UnsupportedReasons.EndNotKept, at(9, 2)])
      const atLogEnd = yield* accountOver(
        [...implemented, intent(2, Roles.Reviewer)],
        repository,
      )
      expect(stopOf(atLogEnd)).toEqual([
        UnsupportedReasons.StartNotKept,
        at(7, 2),
      ])
    }),
  )

  it.effect("stops at a start tree kept before its intent", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        atStart(2, trees.implemented),
        intent(2, Roles.Reviewer),
      ]
      const account = yield* accountOver(events, repository)
      expect(stopOf(account)).toEqual([
        UnsupportedReasons.AttemptUnknown,
        at(7, 2),
      ])
    }),
  )

  it.effect("reads a session with no close as open", () =>
    Effect.gen(function* () {
      const account = yield* accountOver(implemented, repository)
      expect(account.sessionOpen).toBe(true)
      expect(account.complete).toBe(true)
      expect(account.finalTree).toEqual(Option.some(trees.implemented))
    }),
  )
})
