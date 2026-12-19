// The policy `session open` records and checks (dogfood-24 owner rulings 2
// and 4; review finding R2 of 2026-12-08): its flags resolved over the
// configuration's `clients`, and a pin for every client that policy uses.
import { Effect, Option } from "effect"
import { ClientUnpinned, unpinnedInUse } from "../domain/client-pins.ts"
import { PolicyRecorded } from "../domain/events.ts"
import { type SessionId, SessionOpen } from "../domain/session.ts"
import { openedPolicy } from "../features/session-policy.ts"
import type { SessionContext } from "./session-context.ts"

/** The command `options` carry, or one with no policy flag. */
export const commandOf = (options: {
  readonly command?: SessionOpen
}): SessionOpen =>
  Option.getOrElse(
    Option.fromNullishOr(options.command),
    () => new SessionOpen(),
  )

/**
 * The session's `PolicyRecorded` (dogfood-24 owner rulings 2 and 4): the
 * flags of `command` resolved over the configuration's `clients`, which
 * resolved over the default, with each field's source.
 */
export const policyRecorded = (
  context: SessionContext,
  sessionId: SessionId,
  command: SessionOpen,
) => {
  const { policy, sources } = openedPolicy(context.settings.clients, command)
  return new PolicyRecorded({ sessionId, policy, sources })
}

/**
 * Fails with {@link ClientUnpinned} when the policy `command`'s flags
 * resolve over the configuration's gives a role to a client the
 * configuration names no pin for (review finding R2 of 2026-12-08): the
 * configuration's own check sees only its policy, before the flags apply.
 */
export const pinnedPolicy = (context: SessionContext, command: SessionOpen) =>
  Option.match(
    unpinnedInUse(
      openedPolicy(context.settings.clients, command).policy,
      context.settings.pins,
      context.settings.taskReview.client,
    ),
    {
      onNone: () => Effect.void,
      onSome: (used) => Effect.fail(new ClientUnpinned(used)),
    },
  )
