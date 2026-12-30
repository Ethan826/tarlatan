// The prerequisite matrix of the assisted session's commands (plan
// "Commands and their prerequisites", AC1, and its close rules). Each
// command checks only its own prerequisites, so the owner's exits
// (`status`, `step-ended`, `close`) stay reachable when the worktree, a
// client or a file is broken. Program observes the facts in
// `CommandChecks`; Features only decides, the moved-HEAD rule included
// (owner ruling of 2026-11-23, dogfood-3a).
import { Array as Arr, Schema } from "effect"
import type { SessionCommand } from "../domain/session.ts"
import { type SessionState } from "../domain/session-state.ts"
import { Refusal } from "./command-refusals.ts"
import { type CommandChecks } from "./command-checks.ts"
import { isLaunch, quotaHeld } from "./command-prerequisites.ts"
import { rulesFor } from "./command-rules-matrix.ts"

/** The refusal reasons; see command-refusals.ts and its siblings. */
export {
  LockNotHeld,
  WrongState,
  WorktreeCheckFailed,
  PinMismatch,
  HeldBy,
  ReportsNotIntact,
  NotAttested,
  SnapshotRefused,
  TreeChanged,
  NotIncomplete,
  WrongGrant,
  AlreadyAttested,
  HeadMoved,
  Refusal,
} from "./command-refusals.ts"
export {
  CorrectionsExhausted,
  CorrectionsRemain,
  RoundsLimitUnsafe,
} from "./command-refusals-rounds.ts"
export {
  RulingUnknown,
  RulingSuperseded,
  FindingNotRecorded,
  FindingOverruledAlready,
  FindingNotListed,
  FindingsUnreadable,
} from "./command-refusals-rulings.ts"
export {
  ChangeMissesFinding,
  ChangeRestoresRaised,
  FindingListedTwice,
  FindingNamesNoFile,
} from "./command-refusals-settle.ts"
export {
  RestoreHeld,
  NoKeptStart,
  NotABackUpTarget,
  NoKeptTree,
} from "./command-refusals-restore.ts"
export {
  Drift,
  CurrentTreeUnknown,
  NothingChanged,
} from "./command-refusals-drift.ts"
export {
  DepartureNeedsReason,
  GateReviewOwed,
  NoDeparture,
  NoGateOwed,
  NoReviewedTree,
  NoReviewOwed,
} from "./command-refusals-gate.ts"
export {
  NoFindingsToCorrect,
  noFindingsToCorrectNext,
} from "./command-refusals-stopped.ts"

/**
 * The command may run. `waiverStep` is true when a quota hold of the
 * launched provider is in place, so the launch goes to the waiver step
 * (plan "Write protocol", step 3) instead of plain admission.
 */
export class Allowed extends Schema.TaggedClass<Allowed>()("Allowed", {
  waiverStep: Schema.Boolean,
}) {}

/** The command may not run, for every reason in `reasons`. */
export class Refused extends Schema.TaggedClass<Refused>()("Refused", {
  reasons: Schema.NonEmptyArray(Refusal),
}) {}

/**
 * Decides `command` in `state` with `checks`, by the plan's matrix:
 * `status` always; `session open` with no session open; `implement` in
 * an open session with no attempt; `review` after a usable implement or
 * correct, or again, on a tree of the accepted set, after a review asking
 * for changes once one of its findings is overruled or has a settlement
 * that awaits a review (dogfood-56 ruling 1); `correct` after a
 * review asking for changes, or after one its reviewer stopped with
 * findings (dogfood-34, command-rules-correct.ts), up to the session's
 * {@link features/correction-limit!correctionLimit};
 * `reject` while a usable attempt awaits its handoff; `step-ended` for
 * an incomplete attempt and its grant, once; `close` by the close rules;
 * `ruling add` in an open session with no incomplete attempt,
 * superseding only a recorded ruling not yet superseded; `overrule` where
 * `ruling add` runs: of a recorded finding, not yet overruled, of a
 * review asking for changes that awaits its handoff (v0.2.0), by a bare
 * id or a qualified one (dogfood-14), and, by a qualified id, of any
 * other finding `checks.ledger` lists, not yet overruled (dogfood-55);
 * `rounds grant` in an open session
 * with no incomplete attempt, while the raised limit stays a safe
 * integer; `retry` in `Interrupted` with exactly one ended attempt,
 * attested, with the worktree check passing and the attempt's start tree
 * kept (dogfood-8b); `back-up`, each rule judged only once the one before
 * it passes, so each refusal stands alone: the lock, no hold but its own,
 * an open session with no incomplete attempt (`OpenNoAttempt`,
 * `AwaitingHandoff` or `Rejected`), a target among the session's
 * `backUpTargets`, `--attest`, the worktree check passing and the
 * target's tree kept (dogfood-8c owner rulings 6 and 7; the hold right
 * after the lock, as owner finding R2 of the correction asks, so
 * `NotAttested` never joins `RestoreHeld`, and the lock in the same chain,
 * so `LockNotHeld` never joins either, owner finding F6). While a restore holds
 * the session, every
 * command but `status` is refused with `RestoreHeld`, except the same
 * command again (for `back-up`, the same target and `keepCount`) and one
 * close: `--interrupted` for a held retry, `--abandoned` for a held
 * back-up (dogfood-8b owner ruling 5; dogfood-8c owner ruling 7). Every command
 * but `status` needs the
 * lock; the launches also need the worktree check, a HEAD on the
 * session's base, the pin and no non-quota hold, and each handoff its
 * reports, attestation and snapshot; `close --finished` also needs the
 * HEAD on the base. `ruling add`, `overrule`, `rounds grant`, `retry`,
 * `back-up` and `close --unconverged` launch nothing and need no HEAD.
 * `task review` (dogfood-17 owner ruling 3) needs, in any state, the
 * lock, no held restore, the worktree check, the pin of its provider
 * (Codex) and no non-quota hold; it takes no grant, so its verdict never
 * goes to the waiver step, and it needs no HEAD on a base. `task ruling
 * add` (dogfood-18 owner ruling 1) needs exactly the lock and no held
 * restore, in any state: no worktree check, pin or hold check.
 */
export const allowed = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): Allowed | Refused =>
  Arr.match(
    Arr.flatMap(rulesFor(command), (rule) => rule(state, checks)),
    {
      onEmpty: () =>
        new Allowed({ waiverStep: isLaunch(command) && quotaHeld(checks) }),
      onNonEmpty: (reasons) => new Refused({ reasons }),
    },
  )
