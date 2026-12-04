// Shared steps of the waiver-refusal tests: an armed waiver, its expiry and the
// expiring of one.
// Split from waiver-refusals.test.ts; its full header is in
// waiver-refusals-expire.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { Waived, WaiverExpired } from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failsWith, quotaHold } from "./session-steps.ts"

export const waiverOf: Readonly<Record<Client, WaiverId>> = {
  [Clients.Claude]: WaiverId.make("w-claude"),
  [Clients.Codex]: WaiverId.make("w-codex"),
}

/**
 * Arms `provider`'s waiver under its quota hold, as a command that stopped
 * after batch W leaves it.
 */
export const armed = (harness: Harness, provider: Client) =>
  append(harness, [
    quotaHold(provider),
    new Waived({ provider, waiverId: waiverOf[provider] }),
  ])

/** The `WaiverExpired` events in the log. */
export const expiredOf = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Arr.filter(events, Schema.is(WaiverExpired)),
  )

/**
 * Runs `attempt`, which must fail with an error `guard` accepts without
 * launching, and requires that it expired `provider`'s armed waiver.
 */
export const expiresWaiver = (
  harness: Harness,
  provider: Client,
  attempt: Effect.Effect<unknown, unknown>,
  guard: (error: unknown) => boolean,
) =>
  Effect.gen(function* () {
    const launches = harness.client.launches.length
    failsWith(yield* Effect.exit(attempt), guard)
    expect(harness.client.launches.length).toBe(launches)
    expect(yield* expiredOf(harness)).toEqual([
      new WaiverExpired({ waiverId: waiverOf[provider] }),
    ])
  })
