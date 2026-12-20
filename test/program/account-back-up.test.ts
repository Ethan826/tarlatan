import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  AccountRowKinds,
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  attempt,
  backedUp,
  backUpRequested,
  op,
} from "../features/account-fixtures.ts"
import { accountOver } from "./account-fake-git.ts"
import {
  at,
  implemented,
  linkTreesOf,
  repository,
  rowsOf,
  stopOf,
  trees,
} from "./account-trees.ts"
import { before } from "./account-unsupported-cases.ts"

describe("back-up links", () => {
  it.effect("keeps two back-ups to one target, even with equal trees", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        backUpRequested(1, trees.implemented),
        backedUp(1),
        backUpRequested(1, trees.implemented),
        backedUp(1),
      ]
      const account = yield* accountOver(events, repository)
      expect(rowsOf(account)).toEqual([
        ...before,
        [AccountRowKinds.BackUp, 8, null],
        [AccountRowKinds.BackUp, 10, null],
      ])
      expect(linkTreesOf(account).slice(2)).toEqual([
        [trees.implemented, trees.implemented],
        [trees.implemented, trees.implemented],
      ])
      expect(account.finalTree).toEqual(Option.some(trees.implemented))
      expect(account.selfCheck).toBe(SelfCheckResults.Passed)
      expect(account.complete).toBe(true)
    }),
  )

  it.effect("reads the recorded tree, even when it differs from target", () =>
    Effect.gen(function* () {
      const prefix = [
        ...implemented,
        ...attempt(2, Roles.Reviewer, trees.implemented, trees.reviewed),
      ]
      const events = [...prefix, backUpRequested(1, trees.changed), backedUp(1)]
      const prior = yield* accountOver(prefix, repository)
      const account = yield* accountOver(events, repository)
      expect(account.rows.slice(0, -1)).toEqual(prior.rows)
      expect(linkTreesOf(account).at(-1)).toEqual([
        trees.reviewed,
        trees.changed,
      ])
      expect(account.finalTree).toEqual(Option.some(trees.changed))
      expect(account.selfCheck).toBe(SelfCheckResults.Passed)
      expect(account.complete).toBe(true)
      const failed = yield* accountOver(events, repository, {
        exits: [`${trees.reviewed}..${trees.changed}`],
      })
      expect(rowsOf(failed)).toEqual([
        ...before,
        [AccountRowKinds.Review, 10, op(2)],
      ])
      expect(stopOf(failed)).toEqual([UnsupportedReasons.ReadFailed, at(12)])
      expect(failed.finalTree).toEqual(Option.none())
      expect(failed.selfCheck).toBe(SelfCheckResults.NotRun)
      expect(failed.complete).toBe(false)
    }),
  )
})
