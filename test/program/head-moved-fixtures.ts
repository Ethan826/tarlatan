// Shared steps of the moved-HEAD tests: a waiver, its expiry and stop, and a
// worktree whose HEAD has moved.
// Split from head-moved.test.ts; its full header is in head-moved.test.ts.
import {
  Array as Arr,
  Effect,
  Exit,
  Option,
  Schema,
  String as Str,
} from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Waived, WaiverExpired } from "../../src/domain/events.ts"
import { Revision, WaiverId } from "../../src/domain/ids.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { emptyCommit, git } from "../runtime/git-repo.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, quotaHold } from "./session-steps.ts"

/** A HEAD that is not the harness's base. */
export const moved = Revision.make(Str.repeat(40)("f"))

/** The Claude waiver these tests arm. */
export const waiverId = WaiverId.make("w-claude")

/**
 * Arms Claude's waiver under its quota hold, as a command that stopped after
 * batch W leaves it.
 */
export const armed = (harness: Harness) =>
  append(harness, [
    quotaHold(Clients.Claude),
    new Waived({ provider: Clients.Claude, waiverId }),
  ])

/** The `WaiverExpired` events in the log. */
export const expiredOf = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Arr.filter(events, Schema.is(WaiverExpired)),
  )

/** `harness`'s context with a worktree check that passes and reports `head`. */
export const reportingHead = (
  harness: Harness,
  head: Revision,
): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    checkWorktree: () => Effect.succeed(head),
  },
})

/** The typed failure `effect` stopped with, if any. */
export const stopOf = (effect: Effect.Effect<unknown, unknown>) =>
  Effect.map(Effect.exit(effect), (exit) =>
    Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined,
  )

/**
 * Moves the real worktree's HEAD with an empty commit, keeping its tree, and
 * returns the new HEAD.
 */
export const movedHeadOf = (harness: Harness) =>
  Effect.gen(function* () {
    yield* emptyCommit(harness.worktree.path, "moved by the agent")
    return Revision.make(yield* git(harness.worktree.path, "rev-parse", "HEAD"))
  })
