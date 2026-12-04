// Waiver expiry on refusals: an attempt that does not launch the provider, a
// refused `--waive` with Codex, and refusals with no armed waiver.
// Split from waiver-expiry.test.ts; its full header is in
// waiver-expiry-attempts.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Waived, WaiverExpired } from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import {
  CommandRefused,
  QuotaHeld,
  WaiverRefused,
} from "../../src/program/session-errors.ts"
import { closeSession } from "../../src/program/session.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  append,
  failsWith,
  failureHold,
  opened,
  quotaHold,
} from "./session-steps.ts"
import {
  codexWaiver,
  withCodexWaiver,
  armedNow,
} from "./waiver-expiry-fixtures.ts"

const claudeWaiver = WaiverId.make("w-claude")

const refusedRetryExpiresOwn = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [
      quotaHold(Clients.Claude),
      new Waived({ provider: Clients.Claude, waiverId: claudeWaiver }),
      failureHold,
    ])
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: false })),
      Schema.is(CommandRefused),
    )
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(WaiverExpired)),
    ).toEqual([new WaiverExpired({ waiverId: claudeWaiver })])
  })

const closeExpiresOther = (harness: Harness) =>
  Effect.gen(function* () {
    yield* withCodexWaiver(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(WaiverExpired)),
    ).toEqual([new WaiverExpired({ waiverId: codexWaiver })])
    expect((yield* armedNow(harness))[Clients.Codex]).toEqual(Option.none())
  })

const otherWaiverOnlyBatchQ = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [
      new Waived({
        provider: Clients.Codex,
        waiverId: WaiverId.make("w-codex"),
      }),
    ])
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: true })),
      Schema.is(WaiverRefused),
    )
    expect(harness.trace).toMatchObject([
      logBatch("HoldCreated"),
      logBatch("WaiverExpired"),
    ])
    expect(harness.client.launches).toEqual([])
  })

const otherWaiverExpiredOnly = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* append(harness, [
      new Waived({
        provider: Clients.Codex,
        waiverId: WaiverId.make("w-codex"),
      }),
      quotaHold(Clients.Claude),
    ])
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: true })),
      Schema.is(WaiverRefused),
    )
    expect(harness.trace).toMatchObject([logBatch("WaiverExpired")])
    expect(harness.client.launches).toEqual([])
  })

const nothingBeyondQ = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failsWith(
      yield* Effect.exit(implement(harness.context, { waive: false })),
      Schema.is(QuotaHeld),
    )
    expect(harness.trace).toMatchObject([logBatch("HoldCreated")])
    expect(harness.trace).toHaveLength(1)
  })

describe(
  "an attempt that does not launch the " + "waived provider expires its waiver",
  () => {
    it.effect(
      "a refused retry after batch W expires the provider's own armed waiver",
      () => withHarness({}, refusedRetryExpiresOwn),
    )
    it.effect("close expires another provider's armed waiver", () =>
      withHarness({}, closeExpiresOther),
    )
  },
)

describe("a refused --waive with Codex's waiver armed", () => {
  it.effect("under a Claude quota hold, expires only that waiver", () =>
    withHarness({ allowing: false }, otherWaiverExpiredOnly),
  )
  it.effect(
    "with no Claude hold, writes batch Q, then expires that waiver",
    () => withHarness({ allowing: false }, otherWaiverOnlyBatchQ),
  )
})

describe("refusals with no armed waiver", () => {
  it.effect("write nothing beyond batch Q", () =>
    withHarness({ allowing: false }, nothingBeyondQ),
  )
})
