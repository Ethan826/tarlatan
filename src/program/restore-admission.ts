// Steps 1 and 2 of the shared restore order: under the lock, the hold and
// the rules judged from the log, then the rules with the worktree check,
// then, for `back-up` where the current tree is known, with the admission
// snapshot (dogfood-22 owner ruling 8), and the request the restore will
// run for.
import { Array as Arr, Effect, Option, Result } from "effect"
import type { SnapshotKept } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type {
  OpenSession,
  RestoreRequest,
  SessionState,
} from "../domain/session-state.ts"
import type { SessionCommand } from "../domain/session.ts"
import {
  type CommandChecks,
  SnapshotObserved,
} from "../features/command-checks.ts"
import { restoreDriftTree } from "../features/command-rules-drift.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import { takeSnapshot } from "./handoff-facts.ts"
import {
  type LogRead,
  ownerChecks,
  readLog,
  requireAllowed,
  requireFromLog,
  requireUnheld,
} from "./command-start.ts"
import { worktreeReading } from "./worktree-reading.ts"
import type { RestoreCommand } from "./restore-command-shape.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * What the rules allowed under the lock: the log as read, the open session and
 * its request.
 */
export interface Admitted<Request> {
  readonly read: LogRead
  readonly session: OpenSession
  readonly held: boolean
  readonly request: Request
}

/** What choosing the request reads: the session, its state, the kept tree. */
export interface Choosing {
  readonly session: OpenSession
  readonly state: SessionState
  readonly kept: Option.Option<SnapshotKept>
}

/**
 * Steps 1 and 2 under the lock: the log read, the hold and the rules that
 * read the log alone judged from it, then the rules with the worktree
 * check; the request is the held one of this command, or, only when none
 * is held, a fresh one for the kept snapshot, so a rerun's own options
 * (its note) never build a request.
 */
export const admit = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  context: SessionContext,
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const { state } = foldSession(read.events)
    const kept = restore.kept(read.events, state)
    yield* rulesAllow(context, restore, read, kept)
    const session = yield* Effect.fromOption(openSessionOf(state))
    const chosen = yield* Effect.fromOption(
      heldOrFresh(restore, { session, state, kept }),
    )
    return { read, session, ...chosen } satisfies Admitted<Request>
  })

/**
 * This command's held request when one holds the session, otherwise, and
 * only then, a fresh one for the kept snapshot: the request whose tree the
 * restore runs for, once the rules allowed it. Exported so C9's property
 * checks the tree the command requests at every generated prefix (finding
 * F4 of review mxdipt2p-ex8mkr).
 */
export const heldOrFresh = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
  choosing: Choosing,
) => {
  const held = Option.flatMap(choosing.session.heldRestore, (holding) =>
    restore.heldOf(holding.request),
  )
  const fresh = () =>
    Option.flatMap(choosing.kept, (snapshot) =>
      restore.requestOf(choosing.session, choosing.state, snapshot),
    )
  return Option.map(Option.orElse(held, fresh), (request) => ({
    held: Option.isSome(held),
    request,
  }))
}

/**
 * The hold and the rules that read the log alone, judged before the
 * worktree check, then the rules with the worktree check.
 */
const rulesAllow = <
  Request extends RestoreRequest,
  Done extends ProjectEvent,
  Held extends ProjectEvent,
  Refused,
  Holding,
>(
  context: SessionContext,
  restore: RestoreCommand<Request, Done, Held, Refused, Holding>,
  read: LogRead,
  kept: Option.Option<SnapshotKept>,
) =>
  Effect.gen(function* () {
    const { state } = foldSession(read.events)
    const owner = { attested: restore.attested, ...restore.keptChecks(kept) }
    const presumed = { ...ownerChecks(true, Arr.empty()), ...owner }
    yield* requireUnheld(restore.command, state, presumed)
    yield* requireFromLog(restore.command, state, presumed)
    const worktree = yield* worktreeReading(context, read.events)
    const checks = {
      ...ownerChecks(Result.isSuccess(worktree.verdict), Arr.empty()),
      ...owner,
    }
    yield* requireAllowed(restore.command, state, checks)
    yield* admissionSnapshot(context, restore.command, state, checks)
  })

/**
 * `back-up`'s admission snapshot (dogfood-22 owner ruling 8): where the
 * current tree is defined and known and no back-up is held, once the
 * worktree check and the kept target passed, the snapshot is taken and the
 * rules judged again with it, so an unlogged edit refuses with `Drift`
 * and restores nothing. Nothing for `retry` or anywhere else.
 */
const admissionSnapshot = (
  context: SessionContext,
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
) =>
  Option.match(
    Option.flatMap(restoreDriftTree(command, state), () =>
      openSessionOf(state),
    ),
    {
      onNone: () => Effect.void,
      onSome: (session) =>
        Effect.flatMap(takeSnapshot(context, session), (snapshot) =>
          requireAllowed(command, state, {
            ...checks,
            snapshot: new SnapshotObserved({ check: snapshot }),
          }),
        ),
    },
  )
