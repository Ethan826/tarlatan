// `tl account` fails closed (dogfood-40b1 ruling 3; new behavior): each
// event or state outside the supported set stops the walk with its own
// reason, at its own event, the rows before it standing, the self-check not
// run and the account incomplete. A missing object, a failed read and an
// undecodable read are three reasons, never an empty diff. Dogfood-25's
// sequence (a change, a back-up over it, the change again) stops at its
// back-up. Counterexamples: one reason for all; a missing object read as
// no change; walking past the event; a complete account.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  AccountRowKinds,
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import type { Account } from "../../src/domain/account.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  attempt,
  backedUp,
  backUpRequested,
  change,
  op,
} from "../features/account-fixtures.ts"
import { accountOver } from "./account-fake-git.ts"
import { before, type Case, cases } from "./account-unsupported-cases.ts"
import {
  at,
  implemented,
  repository,
  rowsOf,
  stopOf,
  trees,
} from "./account-trees.ts"

/** What a case gave, beside its name. */
const outcomeOf = (name: string, account: Account) => ({
  name,
  rows: rowsOf(account),
  stop: stopOf(account),
  selfCheck: account.selfCheck,
  complete: account.complete,
  finalTree: account.finalTree,
})

/** What a case must give. */
const expectedOf = (testCase: Case) => ({
  name: testCase.name,
  rows: testCase.rows,
  stop: [testCase.reason, testCase.where],
  selfCheck: SelfCheckResults.NotRun,
  complete: false,
  finalTree: Option.none(),
})

/** A case's reason. */
const reasonOfCase = (testCase: Case) => testCase.reason

/** One case's account. */
const accountOf = (testCase: Case) =>
  accountOver(
    testCase.events,
    testCase.repository ?? repository,
    testCase.faults,
  )

describe("tl account outside the supported set", () => {
  it.effect("stops each unsupported case with its own reason and row", () =>
    Effect.gen(function* () {
      for (const testCase of cases) {
        const account = yield* accountOf(testCase)
        expect(outcomeOf(testCase.name, account)).toEqual(expectedOf(testCase))
      }
      expect(new Set(cases.map(reasonOfCase)).size).toBe(12)
    }),
  )

  it.effect("stops dogfood-25's sequence at its back-up", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        ...attempt(2, Roles.Reviewer, trees.implemented, trees.implemented),
        ...attempt(3, Roles.Corrector, trees.implemented, trees.reviewed, 1),
        ...change(4, trees.reviewed, trees.changed),
        ...attempt(5, Roles.Reviewer, trees.changed, trees.changed),
        backUpRequested(3, trees.reviewed),
        backedUp(3),
        ...change(6, trees.reviewed, trees.changed),
      ]
      const account = yield* accountOver(events, repository)
      expect(rowsOf(account)).toEqual([
        ...before,
        [AccountRowKinds.Correction, 14, op(3)],
        [AccountRowKinds.Change, 16, op(4)],
      ])
      expect(stopOf(account)).toEqual([
        UnsupportedReasons.BackUpRequested,
        at(21),
      ])
      expect(account.complete).toBe(false)
    }),
  )
})
