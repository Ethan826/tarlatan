// Shared steps of the waiver-expiry tests: a Codex waiver, armed now and in a
// session.
// Split from waiver-expiry.test.ts; its full header is in
// waiver-expiry-attempts.test.ts.
import { Effect } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Waived } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { foldSession } from "../../src/features/session.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, opened, quotaHold } from "./session-steps.ts"

export const codexWaiver = WaiverId.make("w-codex")

/**
 * Opens a session with Codex's waiver armed, as a Codex command that stopped
 * after batch W leaves it.
 */
export const withCodexWaiver = (
  harness: Harness,
  more: ReadonlyArray<ProjectEvent> = [],
) =>
  Effect.andThen(
    opened(harness),
    append(harness, [
      quotaHold(Clients.Codex),
      new Waived({ provider: Clients.Codex, waiverId: codexWaiver }),
      ...more,
    ]),
  )

/** The armed waivers the log leaves. */
export const armedNow = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) => foldSession(events).armedWaivers)
