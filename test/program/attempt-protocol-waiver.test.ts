// The launch protocol for `implement` (plan "Write protocol", steps 1 and
// 3 to 8, and "Slice A1", attempt-protocol): every case of the waiver
// step under refusing pacing. Real log, ledger and lock; no real client.
// Split from attempt-protocol.test.ts; its full header is in
// attempt-protocol.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { HoldCreated, Waived } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Quota } from "../../src/domain/holds.ts"
import { LedgerSeq, WaiverId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { implement } from "../../src/program/implement.ts"
import { CommandRefused, QuotaHeld } from "../../src/program/session-errors.ts"
import { Windows } from "../../src/domain/window.ts"
import {
  eventsOf,
  ledgerRows,
  logBatch,
  published,
  started,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { nowMono, reading } from "./session-harness-constants.ts"
import {
  append,
  failsWith,
  failureHold,
  intendedOf,
  opened,
  quotaHold,
  waivedOf,
} from "./session-steps.ts"

const freshWaive = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implement(harness.context, { waive: true })
    expect(harness.trace).toMatchObject([
      logBatch("HoldCreated"),
      logBatch("Waived"),
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
      started,
      logBatch("Launched"),
      published("raw.jsonl"),
      published("handoff.md"),
      logBatch(
        "Finished",
        "ReportRecorded",
        "StepCostRecorded",
        "SnapshotKept",
      ),
      ledgerRows("Charged"),
    ])
    const [waived] = yield* waivedOf(harness)
    const [intent] = yield* intendedOf(harness)
    expect(waived?.provider).toBe(Clients.Claude)
    expect(intent?.waiverId).toEqual(Option.some(waived?.waiverId))
    expect(recorded.outcome).toEqual(new Success())
  })

const withoutWaive = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: false })),
      Schema.is(QuotaHeld),
    )
    expect(harness.trace).toMatchObject([logBatch("HoldCreated")])
    const hold = Arr.filter(yield* eventsOf(harness), Schema.is(HoldCreated))
    expect(hold).toMatchObject([
      {
        hold: {
          provider: Clients.Claude,
          windows: [Windows.FiveHour, Windows.Weekly],
          heldMono: Option.none(),
        },
      },
    ])
    harness.trace.length = 0
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: false })),
      Schema.is(QuotaHeld),
    )
    expect(harness.trace).toEqual([])
    expect(harness.client.launches).toEqual([])
  })

const retryWaiveAfterQ = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* Effect.exit(implement(harness.context, { waive: false }))
    harness.trace.length = 0
    yield* implement(harness.context, { waive: true })
    expect(harness.trace.slice(0, 4)).toMatchObject([
      logBatch("Waived"),
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(HoldCreated)).length,
    ).toBe(1)
  })

const retryAfterW = (waive: boolean) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [
      quotaHold(Clients.Claude),
      new Waived({
        provider: Clients.Claude,
        waiverId: WaiverId.make("w-armed"),
      }),
    ])
    yield* implement(harness.context, { waive })
    expect(harness.trace.slice(0, 3)).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    expect((yield* waivedOf(harness)).length).toBe(1)
    const [intent] = yield* intendedOf(harness)
    expect(intent?.waiverId).toEqual(Option.some(WaiverId.make("w-armed")))
  })

const refusedNothingAppended =
  (setup: ReadonlyArray<ProjectEvent>, guard: (error: unknown) => boolean) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      yield* append(harness, setup)
      const before = yield* eventsOf(harness)
      failsWith(
        yield* Effect.exit(implement(harness.context, { waive: true })),
        guard,
      )
      expect(yield* eventsOf(harness)).toEqual(before)
      expect(harness.trace).toEqual([])
      expect(harness.client.launches).toEqual([])
    })

const heldAt = (
  windows: ReadonlyArray<(typeof Windows)[keyof typeof Windows]>,
) =>
  new HoldCreated({
    hold: new Quota({
      provider: Clients.Claude,
      windows,
      heldMono: Option.some({ ...nowMono, micros: 0 }),
      ledgerSeq: LedgerSeq.make(2),
    }),
  })

const releasedByReadings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [heldAt([Windows.FiveHour, Windows.Weekly])])
    yield* harness.rawLedger.transact((tx) =>
      tx.append([reading(Windows.FiveHour), reading(Windows.Weekly)]),
    )
    const recorded = yield* implement(harness.context, { waive: false })
    expect(recorded.outcome).toEqual(new Success())
    expect(harness.trace.slice(0, 3)).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
    ])
    expect((yield* waivedOf(harness)).length).toBe(0)
  })

const notReleasedWithoutWindows = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [heldAt([])])
    yield* harness.rawLedger.transact((tx) =>
      tx.append([reading(Windows.FiveHour), reading(Windows.Weekly)]),
    )
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: false })),
      Schema.is(QuotaHeld),
    )
    expect(harness.trace).toEqual([])
  })

describe("implement: the waiver step under refusing pacing", () => {
  it.effect(
    "a fresh --waive writes Q, then W, then the grant, then I naming the " +
      "waiver",
    () => withHarness({ allowing: false }, freshWaive),
  )
  it.effect(
    "without --waive writes Q only, and a second run appends nothing",
    () => withHarness({ allowing: false }, withoutWaive),
  )
  it.effect(
    "a retry with --waive after Q writes no second hold, then W, grant and I",
    () => withHarness({ allowing: false }, retryWaiveAfterQ),
  )
  it.effect(
    "a retry after W with --waive writes no second Waived and uses the " +
      "armed waiver",
    () => withHarness({ allowing: false }, retryAfterW(true)),
  )
  it.effect(
    "a retry after W without --waive writes no second Waived and uses the " +
      "armed waiver",
    () => withHarness({ allowing: false }, retryAfterW(false)),
  )
  it.effect("a non-quota hold refuses and appends nothing", () =>
    withHarness(
      { allowing: false },
      refusedNothingAppended([failureHold], Schema.is(CommandRefused)),
    ),
  )
  it.effect(
    "a quota hold released by post-hold readings is treated as absent",
    () => withHarness({ allowing: true }, releasedByReadings),
  )
  it.effect(
    "a quota hold naming no window stays in place despite readings",
    () => withHarness({ allowing: true }, notReleasedWithoutWindows),
  )
})
