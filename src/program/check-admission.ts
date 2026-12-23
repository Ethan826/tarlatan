// The admission of `tl check` and `tl check waive` (shared session record
// design, section 4; dogfood-26 rulings 3, 5 and 7; dogfood-27 ruling 3),
// under the project lock the caller holds, in the rules' three phases, each
// decided by `allowed` alone over the facts observed so far: from the log
// and the configuration (the lock, the hold, the state, the tree known,
// checks configured, a completed check or waiver on the tree); then one UTC
// listing when some check has no end (a check of any session in the log
// still running, since a group that outlived its `tl` runs whichever
// session is open now; a listing that cannot be read); then the
// observations (the worktree check, the snapshot's raw checks, drift).
// Every refusal fails with `CommandRefused`, before anything is appended or
// printed, and each is reported once, since a phase is judged only once
// the one before it passes. It also names every check whose directory the
// next run may remove: those that ended and those that read as interrupted.
import { Array as Arr, Effect, Option, Result } from "effect"
import { Clients } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
import type { GroupedProcess } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import {
  type CheckFactsRead,
  listingReadingOf,
  logCheckFacts,
  runningIn,
} from "../features/check-facts.ts"
import { type CheckRecord, checksIn } from "../features/check-record.ts"
import type { GroupListing } from "../features/check-status.ts"
import {
  type CommandChecks,
  SnapshotObserved,
} from "../features/command-checks.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import type { CheckContext } from "./check-context.ts"
import { listingFor } from "./check-listing.ts"
import {
  ownerChecks,
  presumedChecks,
  readLog,
  requireAllowed,
} from "./command-start.ts"
import { takeSnapshot } from "./handoff-facts.ts"
import { worktreeReading } from "./worktree-reading.ts"

/**
 * Admits `command` (see the module comment). Returns the log as read, the
 * open session, its current tree and the checks whose directories may be
 * removed.
 */
export const checkAdmitted = (context: CheckContext, command: SessionCommand) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const { state } = foldSession(read.events)
    const configured = Option.isSome(context.settings.checks)
    const logFacts = logCheckFacts(configured, read.events, state)
    yield* requireAllowed(command, state, presumedWith(logFacts))
    const listing = yield* listingFor(
      context.capabilities.readProcesses,
      checksIn(read.events),
    )
    const facts = {
      ...logFacts,
      listing: listingReadingOf(read.events, listing),
    }
    yield* requireAllowed(command, state, presumedWith(facts))
    const session = yield* observedSession(context, read.events, command, {
      state,
      facts,
    })
    return {
      read,
      session,
      tree: yield* Effect.fromOption(session.currentTree),
      leftovers: leftoversIn(read.events, rowsOf(listing)),
    }
  })

/**
 * The operations of every check in the log, of any session, whose
 * directory the next check may remove: those that ended and those that
 * read as interrupted in `rows`.
 */
export const leftoversIn = (
  events: ReadonlyArray<ProjectEvent>,
  rows: ReadonlyArray<GroupedProcess>,
): ReadonlyArray<OpId> =>
  Arr.map(Arr.filter(checksIn(events), notIn(runningIn(events, rows))), opIdOf)

/** Every observation presumed to pass, with the check facts `facts`. */
const presumedWith = (facts: CheckFactsRead): CommandChecks =>
  presumedChecks(Clients.Claude, false, facts)

/**
 * Phase 3: the worktree check, then the snapshot, each judged by the rules
 * with the facts of the earlier phases; returns the open session.
 */
const observedSession = (
  context: CheckContext,
  events: ReadonlyArray<ProjectEvent>,
  command: SessionCommand,
  judged: { readonly state: SessionState; readonly facts: CheckFactsRead },
) =>
  Effect.gen(function* () {
    const { state, facts } = judged
    const worktree = yield* worktreeReading(context, events)
    const checks: CommandChecks = {
      ...ownerChecks(Result.isSuccess(worktree.verdict), Arr.empty()),
      head: worktree.head,
      checkFacts: facts,
    }
    yield* requireAllowed(command, state, checks)
    const session = yield* Effect.fromOption(openSessionOf(state))
    const snapshot = yield* takeSnapshot(context, session)
    const observed = {
      ...checks,
      snapshot: new SnapshotObserved({ check: snapshot }),
    }
    yield* requireAllowed(command, state, observed)
    return session
  })

/**
 * The listing's rows; none when it could not be read, which phase 2 has
 * already refused.
 */
const rowsOf = (listing: GroupListing): ReadonlyArray<GroupedProcess> =>
  Result.getOrElse(listing, () => Arr.empty())

/** Whether a check is not among `running`. */
const notIn =
  (running: ReadonlyArray<CheckRecord>) =>
  (record: CheckRecord): boolean =>
    !Arr.some(running, (alive) => alive.intended.opId === record.intended.opId)

/** A check's operation. */
const opIdOf = (record: CheckRecord): OpId => record.intended.opId
