// Crash points of the launch protocol (plan "Write protocol", the crash
// table, and "Slice A1", attempt-crash): a failure injected after each
// write leaves the state the table names, the next command the table
// allows works, and no retry launches a client twice;
// here, after batch Q and after batch W.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { HoldCreated, Waived } from "../../src/domain/events.ts"
import { Grant } from "../../src/domain/ledger-rows.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import { closeSession } from "../../src/program/session.ts"
import {
  eventsOf,
  ledgerRows,
  logBatch,
  published,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  opened,
  failLogWhen,
  failLedgerWhen,
  count,
  failed,
} from "./attempt-crash-fixtures.ts"

const afterBatchQ = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLogWhen(harness, Schema.is(Waived))
    failed(yield* Effect.exit(implement(harness.context, { waive: true })))
    expect(harness.trace).toMatchObject([logBatch("HoldCreated")])
    harness.trace.length = 0
    yield* implement(harness.context, { waive: true })
    expect(harness.trace.slice(0, 4)).toMatchObject([
      logBatch("Waived"),
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    expect(count(yield* eventsOf(harness), Schema.is(HoldCreated))).toBe(1)
    expect(harness.client.launches.length).toBe(1)
  })

const afterBatchQClose = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(count(yield* eventsOf(harness), Schema.is(HoldCreated))).toBe(1)
    expect(harness.client.launches).toEqual([])
  })

const afterBatchW = (waive: boolean) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLedgerWhen(harness, Schema.is(Grant))
    failed(yield* Effect.exit(implement(harness.context, { waive: true })))
    expect(harness.trace).toMatchObject([
      logBatch("HoldCreated"),
      logBatch("Waived"),
    ])
    harness.trace.length = 0
    yield* implement(harness.context, { waive })
    expect(harness.trace.slice(0, 3)).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    expect(count(yield* eventsOf(harness), Schema.is(Waived))).toBe(1)
    expect(harness.client.launches.length).toBe(1)
  })

describe("implement: crash points", () => {
  it.effect("after batch Q, the retry with --waive skips Q and writes W", () =>
    withHarness({ allowing: false }, afterBatchQ),
  )
  it.effect("after batch Q, close --abandoned works and leaves the hold", () =>
    withHarness({ allowing: false }, afterBatchQClose),
  )
  it.effect(
    "after batch W, a retry with --waive uses the armed waiver and writes " +
      "no second Waived",
    () => withHarness({ allowing: false }, afterBatchW(true)),
  )
  it.effect(
    "after batch W, a retry without --waive uses the armed waiver",
    () => withHarness({ allowing: false }, afterBatchW(false)),
  )
})
