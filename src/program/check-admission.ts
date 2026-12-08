// The admission of `tl check` and `tl check waive` (shared session record
// design, section 4; dogfood-26 rulings 3, 5 and 7), under the project
// lock the caller holds, in three phases: from the log and the
// configuration (the lock, the hold, the state, the tree known, checks
// configured, a completed check or waiver on the tree); then one UTC
// listing when some check has no end (a check of any session in the log
// still running, since a group that outlived its `tl` runs whichever
// session is open now; a listing that cannot be read); then the
// observations (the
// worktree check, the snapshot's raw checks, drift). Every refusal fails
// with `CommandRefused`, before anything is appended or printed. It also
// names every check whose directory the next run may remove: those that
// ended and those that read as interrupted.
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { Clients } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
import type { GroupedProcess } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import type { CheckFacts } from "../features/check-admission.ts"
import { checkAlive, unended } from "../features/check-liveness.ts"
import {
  type CheckItem,
  type CheckRecord,
  checksIn,
  sessionCheckItems,
} from "../features/check-record.ts"
import {
  type CommandChecks,
  SnapshotObserved,
} from "../features/command-checks.ts"
import { allowed, Refused, type Refusal } from "../features/command-rules.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import type { CheckContext } from "./check-context.ts"
import { listingFor, rowsOrRefused } from "./check-listing.ts"
import { ownerChecks, presumedChecks, readLog } from "./command-start.ts"
import { takeSnapshot } from "./handoff-facts.ts"
import { CommandRefused } from "./session-errors.ts"
import { worktreeReading } from "./worktree-reading.ts"

/** Why a check command is refused for its log facts; see check-admission. */
export type FactRefusals = (facts: CheckFacts) => ReadonlyArray<Refusal>

/**
 * Admits `command` (see the module comment), with `factRefusals` deciding
 * what the configuration and the log's checks refuse. Returns the log as
 * read, the open session, its current tree and the checks whose
 * directories may be removed.
 */
export const checkAdmitted = (
  context: CheckContext,
  command: SessionCommand,
  factRefusals: FactRefusals,
) =>
  Effect.gen(function* () {
    const read = yield* readLog(context.capabilities.log)
    const { state } = foldSession(read.events)
    const facts = factsOf(context, read.events, state)
    const presumed = presumedChecks(Clients.Claude, false)
    const fromLog = ruleReasons(command, state, presumed)
    yield* refused([...fromLog, ...factRefusals(facts)])
    const rows = yield* livenessAdmitted(
      context,
      read.events,
      facts,
      factRefusals,
    )
    const session = yield* observedSession(context, read.events, command, state)
    const tree = yield* Effect.fromOption(session.currentTree)
    return { read, session, tree, leftovers: leftoversIn(read.events, rows) }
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
  Arr.map(Arr.filter(checksIn(events), settledIn(rows)), opIdOf)

/**
 * Phase 2: the listing when some check has no end, refused when it cannot
 * be read, then the refusals with the running checks of every session in
 * the log, not only the open one's. Returns the listing's rows.
 */
const livenessAdmitted = (
  context: CheckContext,
  events: ReadonlyArray<ProjectEvent>,
  facts: CheckFacts,
  factRefusals: FactRefusals,
) =>
  Effect.gen(function* () {
    const { readProcesses } = context.capabilities
    const listing = yield* listingFor(readProcesses, checksIn(events))
    const rows = yield* rowsOrRefused(listing)
    const running = Arr.filter(checksIn(events), aliveIn(rows))
    yield* refused(factRefusals({ ...facts, running }))
    return rows
  })

/** The facts the check refusals are decided over, with nothing running. */
const factsOf = (
  context: CheckContext,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): CheckFacts => {
  const session = openSessionOf(state)
  return {
    configured: Option.isSome(context.settings.checks),
    tree: Option.flatMap(session, (open) => open.currentTree),
    items: Option.match(session, {
      onNone: (): ReadonlyArray<CheckItem> => [],
      onSome: (open) => sessionCheckItems(events, open.opened.sessionId),
    }),
    running: [],
  }
}

/**
 * Phase 3: the worktree check, then the snapshot, each judged by the
 * session rules; returns the open session.
 */
const observedSession = (
  context: CheckContext,
  events: ReadonlyArray<ProjectEvent>,
  command: SessionCommand,
  state: SessionState,
) =>
  Effect.gen(function* () {
    const worktree = yield* worktreeReading(context, events)
    const checks: CommandChecks = {
      ...ownerChecks(Result.isSuccess(worktree.verdict), []),
      head: worktree.head,
    }
    yield* refused(ruleReasons(command, state, checks))
    const session = yield* Effect.fromOption(openSessionOf(state))
    const snapshot = yield* takeSnapshot(context, session)
    const observed = {
      ...checks,
      snapshot: new SnapshotObserved({ check: snapshot }),
    }
    yield* refused(ruleReasons(command, state, observed))
    return session
  })

/** The session rules' reasons for `command`, none when they allow it. */
const ruleReasons = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): ReadonlyArray<Refusal> => {
  const verdict = allowed(command, state, checks)
  return Schema.is(Refused)(verdict) ? verdict.reasons : []
}

/** Fails with `CommandRefused` for `reasons`, unless there are none. */
const refused = (reasons: ReadonlyArray<Refusal>) =>
  Arr.match(reasons, {
    onEmpty: () => Effect.void,
    onNonEmpty: (some) => Effect.fail(new CommandRefused({ reasons: some })),
  })

/** Whether a check with no end is alive in `rows`. */
const aliveIn =
  (rows: ReadonlyArray<GroupedProcess>) =>
  (record: CheckRecord): boolean =>
    unended(record) && checkAlive(record, rows)

/** Whether a check ended, or has no end and is not alive in `rows`. */
const settledIn =
  (rows: ReadonlyArray<GroupedProcess>) =>
  (record: CheckRecord): boolean =>
    !aliveIn(rows)(record)

/** A check's operation. */
const opIdOf = (record: CheckRecord): OpId => record.intended.opId
