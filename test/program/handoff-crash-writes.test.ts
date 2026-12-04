// Crash points of `review` and `correct` (plan "Slice A2",
// handoff-crash; "Write protocol", the crash table): a failure injected
// after the snapshot's staging, batch W, the grant, batch I, batch L and
// batch F leaves the state the table names, the next command the table
// allows works, and no retry launches a client twice. A refused retry
// stages nothing, and the settle step cancels an orphan grant before the
// retry takes its own.

// Crash points of `review` and `correct` (plan "Slice A2",
// handoff-crash; "Write protocol", the crash table): a failure injected
// after the snapshot's staging, batch W and the grant leaves the state the
// table names, the next command the table allows works, and no retry
// launches a client twice. A refused retry stages nothing, and the settle
// step cancels an orphan grant before the retry takes its own.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Intended, SnapshotTaken, Waived } from "../../src/domain/events.ts"
import { Grant, GrantCanceled } from "../../src/domain/ledger-rows.ts"
import { commandOfCall } from "./handoff-steps.ts"
import { ledgerRows, rowsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  type Case,
  reviewCase,
  correctCase,
  failLogWhen,
  failLedgerWhen,
  count,
  appendedBy,
  failedRun,
} from "./handoff-crash-fixtures.ts"

const afterStaging = (testCase: Case) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* testCase.setup(harness)
    const launches = harness.client.launches.length
    testCase.failAfterStaging(harness)
    const appended = yield* failedRun(harness, testCase.run(harness, true))
    expect(
      harness.gitCalls.some((call) => commandOfCall(call)[0] === "write-tree"),
    ).toBe(true)
    expect(appended).toEqual([])
    expect(harness.client.launches.length).toBe(launches)
    yield* testCase.run(harness, true)
    expect(harness.client.launches.length).toBe(launches + 1)
  })

const afterBatchW = (testCase: Case) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* testCase.setup(harness)
    yield* testCase.holdProvider(harness)
    const launches = harness.client.launches.length
    failLedgerWhen(harness, Schema.is(Grant))
    const appended = yield* failedRun(harness, testCase.run(harness, true))
    expect(count(appended, Schema.is(Waived))).toBe(1)
    expect(count(appended, Schema.is(Intended))).toBe(0)
    const retried = yield* appendedBy(harness, testCase.run(harness, false))
    expect(count(retried, Schema.is(Waived))).toBe(0)
    expect(
      Arr.findFirst(retried, Schema.is(Intended)).pipe(
        Option.flatMap((intent) => intent.waiverId),
      ),
    ).toEqual(
      Option.map(
        Arr.findFirst(appended, Schema.is(Waived)),
        (waived) => waived.waiverId,
      ),
    )
    expect(harness.client.launches.length).toBe(launches + 1)
  })

const afterGrant = (testCase: Case) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* testCase.setup(harness)
    const launches = harness.client.launches.length
    failLogWhen(harness, Schema.is(Intended))
    const appended = yield* failedRun(harness, testCase.run(harness, true))
    expect(count(appended, Schema.is(Intended))).toBe(0)
    expect(count(appended, Schema.is(SnapshotTaken))).toBe(0)
    harness.trace.length = 0
    yield* testCase.run(harness, true)
    expect(harness.trace[0]).toMatchObject(ledgerRows("GrantCanceled"))
    const canceled = Arr.filter(
      yield* rowsOf(harness),
      Schema.is(GrantCanceled),
    )
    expect(canceled.map((row) => row.cause)).toEqual(["orphan"])
    expect(harness.client.launches.length).toBe(launches + 1)
  })

describe.each([reviewCase, correctCase])("$name: crash points", (testCase) => {
  it.effect(
    "after the snapshot is staged, nothing is recorded and the retry " +
      "launches once",
    () => withHarness({ repository: true }, afterStaging(testCase)),
    repositoryHarnessMillis,
  )
  it.effect(
    "after batch W, a retry without --waive uses the armed waiver and " +
      "writes no second Waived",
    () => withHarness({ repository: true }, afterBatchW(testCase)),
    repositoryHarnessMillis,
  )
  it.effect(
    "after the grant, the next settle cancels it orphan and the retry " +
      "launches once",
    () => withHarness({ repository: true }, afterGrant(testCase)),
    repositoryHarnessMillis,
  )
})
