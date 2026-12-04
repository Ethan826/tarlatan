// Shared steps of the waiver-cause tests: an armed waiver, its expiry and stop,
// a task copy and a check.
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import {
  SessionOpened,
  Waived,
  WaiverExpired,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, quotaHold } from "./session-steps.ts"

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

/** The open session's recorded task copy. */
export const taskCopyOf = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events: ReadonlyArray<ProjectEvent>) =>
    Effect.fromOption(
      Option.map(
        Arr.findLast(events, Schema.is(SessionOpened)),
        (event) => event.taskPath,
      ),
    ),
  )

/** `harness`'s context with its worktree check replaced by `check`. */
export const withCheck = (
  harness: Harness,
  check: SessionContext["capabilities"]["checkWorktree"],
): SessionContext => ({
  ...harness.context,
  capabilities: { ...harness.context.capabilities, checkWorktree: check },
})

/** The typed failure `attempt` stopped with, if any. */
export const stopOf = (attempt: Effect.Effect<unknown, unknown>) =>
  Effect.map(Effect.exit(attempt), (exit) =>
    Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined,
  )
