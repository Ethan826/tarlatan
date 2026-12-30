// A restore the open session is held by (v0.2.0 design, "Retry and
// back-up"; dogfood-8b owner ruling 5): the request and its last result.
// Apart from session-state.ts, which re-exports them, so that module stays
// within its length (dogfood-56 ruling 17).
import { Schema } from "effect"
import {
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
} from "./retry-events.ts"

/**
 * A request to restore the worktree: a retry's or a back-up's (v0.2.0 design,
 * "Retry and back-up").
 */
export const RestoreRequest = Schema.Union([RetryRequested, BackUpRequested])
/** A restore request; see {@link RestoreRequest}. */
export type RestoreRequest = typeof RestoreRequest.Type

/**
 * A restore's result that keeps the session held: incomplete or unverified, of
 * either command.
 */
export const HeldResult = Schema.Union([
  RetryIncomplete,
  RetryUnverified,
  BackUpIncomplete,
  BackUpUnverified,
])
/** A result that keeps the session held; see {@link HeldResult}. */
export type HeldResult = typeof HeldResult.Type

/**
 * A restore request with no result yet, or whose last result is
 * incomplete or unverified (v0.2.0 design, "Back-up", the hold;
 * dogfood-8b owner ruling 5): `request` and its `last` result, if any.
 * While one is held, every command but `status`, the same command again
 * and one close is refused with `RestoreHeld`; the state's tag stays what
 * it was.
 */
export const HeldRestore = Schema.Struct({
  request: RestoreRequest,
  last: Schema.Option(HeldResult),
})
/** A held restore; see {@link HeldRestore}. */
export type HeldRestore = typeof HeldRestore.Type
