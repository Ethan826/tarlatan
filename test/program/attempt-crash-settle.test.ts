// Crash points of the launch protocol (plan "Write protocol", the crash
// table, and "Slice A1", attempt-crash): a failure injected after each
// write leaves the state the table names, the next command the table
// allows works, and no retry launches a client twice;
// here, after the raw file's publication, after batch F, with a failed
// settle and with `PositionMoved` on batch I.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { existsSync } from "node:fs"
import {
  Finished,
  Intended,
  PositionMoved,
  LogPosition,
} from "../../src/domain/events.ts"
import { Charged, GrantCanceled } from "../../src/domain/ledger-rows.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import { closeSession } from "../../src/program/session.ts"
import { LostRace } from "../../src/program/session-errors.ts"
import {
  eventsOf,
  ledgerRows,
  published,
  rowsOf,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  opened,
  failLogWhen,
  failLedgerWhen,
  count,
  failed,
  refusedRetry,
  interruptedClose,
} from "./attempt-crash-fixtures.ts"

const afterRawPublished = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.publishFails = Option.some((path) =>
      path.endsWith(".handoff.md"),
    )
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    const [intent] = Arr.filter(yield* eventsOf(harness), Schema.is(Intended))
    const sessionPrefix =
      harness.client.launches[0]?.rawPath.replace(/\.streaming$/, "") ?? ""
    expect(existsSync(sessionPrefix)).toBe(true)
    expect(sessionPrefix).toContain(intent?.opId ?? "missing")
    expect(count(yield* eventsOf(harness), Schema.is(Finished))).toBe(0)
    yield* refusedRetry(harness)
    expect(harness.client.launches.length).toBe(1)
    yield* interruptedClose(harness)
  })

const afterBatchF = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLedgerWhen(harness, Schema.is(Charged))
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    expect(count(yield* eventsOf(harness), Schema.is(Finished))).toBe(1)
    expect(count(yield* rowsOf(harness), Schema.is(Charged))).toBe(0)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(count(yield* rowsOf(harness), Schema.is(Charged))).toBe(1)
    expect(harness.client.launches.length).toBe(1)
  })

const failedSettle = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failLogWhen(harness, Schema.is(Intended))
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    failLedgerWhen(harness, Schema.is(GrantCanceled))
    const rowsBefore = yield* rowsOf(harness)
    harness.trace.length = 0
    failed(yield* Effect.exit(implement(harness.context, { waive: false })))
    expect(yield* rowsOf(harness)).toEqual(rowsBefore)
    expect(harness.trace).toEqual([])
    yield* implement(harness.context, { waive: false })
    expect(count(yield* rowsOf(harness), Schema.is(GrantCanceled))).toBe(1)
    expect(harness.client.launches.length).toBe(1)
  })

const movedOnBatchI = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const moved = new PositionMoved({
      expected: LogPosition.make(0),
      actual: LogPosition.make(1),
    })
    failLogWhen(harness, Schema.is(Intended), moved)
    const exit = yield* Effect.exit(
      implement(harness.context, { waive: false }),
    )
    expect(
      Exit.isFailure(exit) &&
        Option.exists(Exit.findErrorOption(exit), Schema.is(LostRace)),
    ).toBe(true)
    expect(harness.trace).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
      ledgerRows("GrantCanceled"),
    ])
    const canceled = Arr.filter(
      yield* rowsOf(harness),
      Schema.is(GrantCanceled),
    )
    expect(canceled.map((row) => row.cause)).toEqual(["lostRace"])
    expect(count(yield* eventsOf(harness), Schema.is(Intended))).toBe(0)
    expect(harness.client.launches).toEqual([])
    yield* implement(harness.context, { waive: false })
    expect(harness.client.launches.length).toBe(1)
  })

describe("implement: crash points", () => {
  it.effect(
    "after the raw file's publication, it stays as an orphan and the " +
      "attempt is incomplete",
    () => withHarness({}, afterRawPublished),
  )
  it.effect(
    "after batch F, the charge is pending and the next settle writes it",
    () => withHarness({}, afterBatchF),
  )
  it.effect(
    "a failed settle transaction writes nothing and launches nothing; the " +
      "next settle runs",
    () => withHarness({}, failedSettle),
  )
  it.effect(
    "PositionMoved on batch I cancels the grant as a lost race and " +
      "launches nothing",
    () => withHarness({}, movedOnBatchI),
  )
})
