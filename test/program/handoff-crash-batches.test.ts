// Crash points of `review` and `correct` (plan "Slice A2",
// handoff-crash; "Write protocol", the crash table): a failure injected
// after batch I, batch L and batch F leaves the state the table names, the
// next command the table allows works, and no retry launches a client
// twice.
// Split from handoff-crash.test.ts; its full header is in
// handoff-crash-writes.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Finished, Intended, Launched } from "../../src/domain/events.ts"
import { Charged } from "../../src/domain/ledger-rows.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { closeSession } from "../../src/program/session.ts"
import { rowsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  type Case,
  reviewCase,
  correctCase,
  failLogWhen,
  failLedgerWhen,
  count,
  failedRun,
  refusedRetry,
  interruptedClose,
} from "./handoff-crash-fixtures.ts"

const afterBatchI = (testCase: Case) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* testCase.setup(harness)
    const launches = harness.client.launches.length
    harness.inject.startFails = true
    const appended = yield* failedRun(harness, testCase.run(harness, true))
    expect(count(appended, Schema.is(Intended))).toBe(1)
    expect(count(appended, Schema.is(Launched))).toBe(0)
    harness.inject.startFails = false
    yield* refusedRetry(harness, testCase)
    expect(harness.client.launches.length).toBe(launches)
    yield* interruptedClose(harness)
  })

const afterBatchL = (testCase: Case) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* testCase.setup(harness)
    const launches = harness.client.launches.length
    failLogWhen(harness, Schema.is(Finished))
    const appended = yield* failedRun(harness, testCase.run(harness, true))
    expect(count(appended, Schema.is(Launched))).toBe(1)
    expect(count(appended, Schema.is(Finished))).toBe(0)
    yield* refusedRetry(harness, testCase)
    expect(harness.client.launches.length).toBe(launches + 1)
    yield* interruptedClose(harness)
  })

const afterBatchF = (testCase: Case) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* testCase.setup(harness)
    const launches = harness.client.launches.length
    const chargedBefore = count(yield* rowsOf(harness), Schema.is(Charged))
    failLedgerWhen(harness, Schema.is(Charged))
    const appended = yield* failedRun(harness, testCase.run(harness, true))
    expect(count(appended, Schema.is(Finished))).toBe(1)
    expect(count(yield* rowsOf(harness), Schema.is(Charged))).toBe(
      chargedBefore,
    )
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(count(yield* rowsOf(harness), Schema.is(Charged))).toBe(
      chargedBefore + 1,
    )
    expect(harness.client.launches.length).toBe(launches + 1)
  })

describe.each([reviewCase, correctCase])("$name: crash points", (testCase) => {
  it.effect(
    "after batch I, the attempt is incomplete: retry refused, step-ended " +
      "and close --interrupted",
    () => withHarness({ repository: true }, afterBatchI(testCase)),
    repositoryHarnessMillis,
  )
  it.effect(
    "after batch L, the attempt is incomplete and the retry never launches " +
      "again",
    () => withHarness({ repository: true }, afterBatchL(testCase)),
    repositoryHarnessMillis,
  )
  it.effect(
    "after batch F, the charge is pending and the next settle writes it",
    () => withHarness({ repository: true }, afterBatchF(testCase)),
    repositoryHarnessMillis,
  )
})
