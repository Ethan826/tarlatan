// Crash points of the launch protocol (plan "Write protocol", the crash
// table, and "Slice A1", attempt-crash): a failure injected after each
// write leaves the state the table names, the next command the table
// allows works, and no retry launches a client twice;
// here, after the grant, after batch I and after batch L.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { Finished, Intended, Launched } from "../../src/domain/events.ts"
import { GrantCanceled } from "../../src/domain/ledger-rows.ts"
import { implement } from "../../src/program/implement.ts"
import {
  eventsOf,
  ledgerRows,
  logBatch,
  published,
  rowsOf,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  opened,
  failLogWhen,
  count,
  failed,
  refusedRetry,
  interruptedClose,
} from "./attempt-crash-fixtures.ts"

const afterGrant = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLogWhen(harness, Schema.is(Intended))
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    expect(harness.trace).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
    ])
    harness.trace.length = 0
    yield* implement(harness.context, { waive: false })
    expect(harness.trace.slice(0, 4)).toMatchObject([
      ledgerRows("GrantCanceled"),
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    const canceled = Arr.filter(
      yield* rowsOf(harness),
      Schema.is(GrantCanceled),
    )
    expect(canceled.map((row) => row.cause)).toEqual(["orphan"])
    expect(harness.client.launches.length).toBe(1)
  })

const afterBatchI = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.startFails = true
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    expect(harness.trace).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    harness.inject.startFails = false
    yield* refusedRetry(harness)
    expect(harness.client.launches).toEqual([])
    yield* interruptedClose(harness)
  })

const afterBatchL = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLogWhen(harness, Schema.is(Finished))
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    expect(count(yield* eventsOf(harness), Schema.is(Launched))).toBe(1)
    expect(count(yield* eventsOf(harness), Schema.is(Finished))).toBe(0)
    yield* refusedRetry(harness)
    expect(harness.client.launches.length).toBe(1)
    yield* interruptedClose(harness)
  })

describe("implement: crash points", () => {
  it.effect(
    "after the grant, the next settle cancels it orphan and the retry " +
      "launches once",
    () => withHarness({}, afterGrant),
  )
  it.effect(
    "after batch I, the attempt is incomplete: retry refused, step-ended " +
      "and close --interrupted",
    () => withHarness({}, afterBatchI),
  )
  it.effect(
    "after batch L, the attempt is incomplete and the retry never launches " +
      "again",
    () => withHarness({}, afterBatchL),
  )
})
