// The prerequisites most commands share: the lock, the worktree check, the
// pin, the reports, the attestation, the holds, the HEAD and the state.
import { Array as Arr, Match, Option, Schema } from "effect"
import { type Hold, Quota } from "../domain/holds.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import {
  HeldBy,
  LockNotHeld,
  movedHead,
  NotAttested,
  PinMismatch,
  Refusal,
  ReportsNotIntact,
  WorktreeCheckFailed,
  WrongState,
} from "./command-refusals.ts"
import { blocks } from "./holds.ts"
import { type CommandChecks, type Rule } from "./command-checks.ts"

/** Refuses with each hold that is not a quota hold. */
export const noNonQuotaHold: Rule = (_state, checks) =>
  Arr.map(
    Arr.filter(checks.holds, (hold) => !Schema.is(Quota)(hold)),
    heldBy,
  )

/**
 * Refuses a HEAD that was read and is not the open session's base (owner
 * ruling of 2026-11-23): the launches and `close --finished` use it, the
 * owner's exits never do. See `movedHead`.
 */
export const headOnBase: Rule = (state, checks) =>
  Option.toArray(movedHead(state, checks.head))

/** Refuses with the state unless `accepts` it. */
export const stateIs =
  (accepts: (state: SessionState) => boolean): Rule =>
  (state) =>
    accepts(state) ? Arr.empty() : [new WrongState({ state })]

/** Whether the command launches a client. */
export const isLaunch = (command: SessionCommand): boolean =>
  Match.value(command).pipe(
    Match.tag("Implement", "Review", "Correct", () => true),
    Match.orElse(() => false),
  )

/** Whether a quota hold of the launched provider is in place. */
export const quotaHeld = (checks: CommandChecks): boolean =>
  Arr.some(
    checks.holds,
    (hold) => Schema.is(Quota)(hold) && blocks(hold, checks.provider),
  )

// `requires` stays above `lock` and the other rules, which call it as the
// module loads; `launchHolds` stays above `launch` for the same reason.
/** A rule that holds when `fact` does, and otherwise refuses with `reason`. */
const requires =
  (
    fact: (checks: CommandChecks) => boolean,
    reason: (checks: CommandChecks) => Refusal,
  ): Rule =>
  (_state, checks) =>
    fact(checks) ? Arr.empty() : [reason(checks)]

/** Requires that: the lock is held. */
export const lock = requires(
  (checks) => checks.lockHeld,
  () => new LockNotHeld(),
)

/** Requires that: the worktree check passed. */
export const worktree = requires(
  (checks) => checks.worktreeCheckPassed,
  () => new WorktreeCheckFailed(),
)

/** Requires that: the launched client's version matches its pin. */
export const pin = requires(
  (checks) => checks.pinMatches,
  (checks) => new PinMismatch({ provider: checks.provider }),
)

/** Requires that: the owner attested with `--attest`. */
export const attest = requires(
  (checks) => checks.attested,
  () => new NotAttested(),
)

/** Requires that: the reports of the last attempt are intact. */
const reports = requires(
  (checks) => checks.reportsIntact,
  () => new ReportsNotIntact(),
)

/**
 * What every launch after an attempt needs: its reports and the owner's
 * attestation.
 */
export const handoff: ReadonlyArray<Rule> = [reports, attest]

/**
 * Refuses with each hold that blocks the provider, except its own quota hold.
 */
const launchHolds: Rule = (_state, checks) =>
  Arr.map(
    Arr.filter(
      checks.holds,
      (hold) => blocks(hold, checks.provider) && !Schema.is(Quota)(hold),
    ),
    heldBy,
  )

/** What every launch needs besides the lock and the state. */
export const launch: ReadonlyArray<Rule> = [
  worktree,
  headOnBase,
  pin,
  launchHolds,
]

/** The refusal naming one blocking hold. */
const heldBy = (hold: Hold): Refusal => new HeldBy({ hold })
