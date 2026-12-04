// The attempt Claude's usage limit cut off (dogfood-13 owner ruling 4), in
// two shapes: `RateLimitedAttempt`, which Features' `rate-limited.ts`
// decides, with the back-up target as a typed `BackUpTarget`; and
// `RateLimitedReport`, which status shows, with that target rendered as
// the owner's `back-up` command by Format's `back-up-command.ts`.
import { Schema } from "effect"
import { OpId } from "./ids.ts"
import { Role } from "./roles.ts"
import { BackUpTarget } from "./session-commands.ts"
import { Window } from "./window.ts"

/**
 * The open session's last attempt when the usage limit cut it off and the
 * line still stands on it (dogfood-13 owner ruling 4): its operation, its
 * role, the windows that rejected it, and `target`, the latest back-up
 * target before it (the preceding step's operation, or the open). A
 * back-up to that target restores its tree and, without `--keep-count`,
 * refunds a correction.
 */
export const RateLimitedAttempt = Schema.Struct({
  opId: OpId,
  role: Role,
  windows: Schema.Array(Window),
  target: BackUpTarget,
})

/**
 * A rate-limited attempt as Features selects it; see
 * {@link RateLimitedAttempt}.
 */
export type RateLimitedAttempt = typeof RateLimitedAttempt.Type

/**
 * A {@link RateLimitedAttempt} as status shows it: the same operation,
 * role and windows, and `backUp`, the command that goes on,
 * `back-up <target> --note <reason> --attest`, whose target is `open` or
 * the preceding step's operation id.
 */
export const RateLimitedReport = Schema.Struct({
  opId: OpId,
  role: Role,
  windows: Schema.Array(Window),
  backUp: Schema.String,
})

/** A rate-limited attempt as status shows it; see {@link RateLimitedReport}. */
export type RateLimitedReport = typeof RateLimitedReport.Type
