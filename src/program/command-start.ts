// What every assisted-session command reads before it decides (plan
// "Commands and their prerequisites", "Write protocol" step 1): the whole
// log with its position, the recorded supervisor worktree and its check,
// the version pin, the holds in place, and the rules' verdict. Program
// only reads here; Features decides.
import { Array as Arr, Clock, Effect, Option, Schema } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import {
  type LoggedEvent,
  LogPosition,
  type ProjectLog,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { Roles } from "../domain/roles.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import { allowed, Allowed } from "../features/command-rules.ts"
import { type CommandChecks } from "../features/command-checks.ts"
import { holdRefusals, logRefusals } from "../features/command-rules-restore.ts"
import { holdsInPlace, pinMatches } from "../features/launch-facts.ts"
import type { LedgerSnapshot } from "../domain/ledger.ts"
import type {
  SessionCapabilities,
  SessionContext,
  SessionSettings,
} from "./session-context.ts"
import { presumedOnReviewedTree, presumedPassing } from "./handoff-facts.ts"
import { CommandRefused } from "./session-errors.ts"

/**
 * The log as one command read it: every event and the position after the last.
 */
export interface LogRead {
  readonly position: LogPosition
  readonly logged: ReadonlyArray<LoggedEvent>
  readonly events: ReadonlyArray<ProjectEvent>
}

/** Reads the whole log; needs only the log's read. */
export const readLog = (log: Pick<ProjectLog, "readFrom">) =>
  Effect.map(log.readFrom(LogPosition.make(0)), (logged): LogRead => ({
    position: Option.getOrElse(
      Option.map(Arr.last(logged), (entry) => entry.position),
      () => LogPosition.make(0),
    ),
    logged,
    events: Arr.map(logged, (entry) => entry.event),
  }))

/**
 * Whether the installed `client` matches its pin. A client that cannot
 * be started does not match.
 */
export const pinReading = (
  context: {
    readonly capabilities: Pick<SessionCapabilities, "readClientVersion">
    readonly settings: Pick<SessionSettings, "pins">
  },
  client: Client,
) =>
  Effect.match(context.capabilities.readClientVersion(client), {
    onFailure: () => false,
    onSuccess: (output) => pinMatches(context.settings.pins[client], output),
  })

/**
 * What {@link holdsFrom} reads besides the log and the ledger: the clocks and
 * the admission settings.
 */
export interface HoldsContext {
  readonly capabilities: Pick<SessionCapabilities, "nowMono">
  readonly settings: Pick<SessionSettings, "admission" | "estimates">
}

/**
 * The holds in place now: the log's holds less quota holds that readings
 * release.
 */
export const holdsNow = (context: SessionContext, read: LogRead) =>
  Effect.flatMap(
    context.capabilities.ledger.transact((tx) => tx.read),
    (snapshot) => holdsFrom(context, read, snapshot),
  )

/**
 * The holds in place now, from the log as read and a ledger snapshot read by
 * the caller.
 */
export const holdsFrom = (
  context: HoldsContext,
  read: LogRead,
  snapshot: LedgerSnapshot,
) =>
  Effect.gen(function* () {
    return holdsInPlace(read.logged, snapshot, {
      now: yield* Clock.currentTimeMillis,
      nowMono: yield* context.capabilities.nowMono,
      context: context.settings.admission,
      estimate: estimateOf(context.settings),
    })
  })

/**
 * The checks of a command that launches nothing: the lock is held, the
 * worktree check passed or not, these holds are in place, and no HEAD
 * was read. `close --finished` adds its own HEAD read (handoff.ts).
 */
export const ownerChecks = (
  worktreePassed: boolean,
  holds: CommandChecks["holds"],
): CommandChecks => ({
  lockHeld: true,
  worktreeCheckPassed: worktreePassed,
  head: Option.none(),
  provider: Clients.Claude,
  pinMatches: true,
  holds,
  reportsIntact: true,
  attested: false,
  snapshot: Option.none(),
  keptStart: Option.none(),
  keptTarget: Option.none(),
})

/** Fails with {@link CommandRefused} unless the rules allow `command`. */
export const requireAllowed = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
) => {
  const verdict = allowed(command, state, checks)
  return Schema.is(Allowed)(verdict)
    ? Effect.succeed(verdict)
    : Effect.fail(new CommandRefused({ reasons: verdict.reasons }))
}

/**
 * The checks of `command` with every observation presumed to pass: the
 * lock held, the worktree check passed, no HEAD read, `provider`'s pin
 * matching, no hold, the reports intact, the owner's attestation, and a
 * snapshot that passes the raw checks, on the reviewed tree when a
 * review was given one. Only {@link requireUnheld} judges with them.
 */
export const presumedChecks = (
  provider: Client,
  state: SessionState,
): CommandChecks => ({
  ...ownerChecks(true, []),
  provider,
  attested: true,
  snapshot: Option.orElse(presumedOnReviewedTree(state), () =>
    presumedPassing(state),
  ),
})

/**
 * Refuses `command` while a restore holds the open session and the hold
 * does not let it run (dogfood-8b owner ruling 5), from the log alone and
 * so before the command observes anything that could fail first: the
 * settle step's ledger, the worktree check, the holds, the pin, the
 * reports, HEAD or a snapshot (owner finding F1). The reasons are the
 * rules' with `presumed`, so `RestoreHeld` is reported beside what the
 * log alone refuses. Does nothing when the hold does not refuse
 * `command`; the command's own checks then decide it.
 */
export const requireUnheld = (
  command: SessionCommand,
  state: SessionState,
  presumed: CommandChecks,
) =>
  Arr.match(holdRefusals(command, state), {
    onEmpty: () => Effect.void,
    onNonEmpty: () => Effect.asVoid(requireAllowed(command, state, presumed)),
  })

/**
 * Refuses `command` when the rules it judges from the log and the
 * owner's options alone, before its worktree check, already refuse it
 * (owner findings F1 of dogfood-8c and of its correction): for `back-up`,
 * the hold, the state, the target and `--attest`, so a check that cannot
 * run never hides them. The reasons are the rules' with `presumed`, which
 * must carry the owner's real `attested`; the worktree check cannot change
 * them once one of those rules refuses. Does nothing otherwise; the
 * command's own checks then decide it.
 */
export const requireFromLog = (
  command: SessionCommand,
  state: SessionState,
  presumed: CommandChecks,
) =>
  Arr.match(logRefusals(command, state, presumed), {
    onEmpty: () => Effect.void,
    onNonEmpty: () => Effect.asVoid(requireAllowed(command, state, presumed)),
  })

/**
 * A provider's next grant estimate: the implementer's for Claude, the
 * reviewer's for Codex.
 */
const estimateOf =
  (settings: Pick<SessionSettings, "estimates">) =>
  (provider: Client): number =>
    settings.estimates[
      provider === Clients.Claude ? Roles.Implementer : Roles.Reviewer
    ]
