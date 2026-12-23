// `tl change --by owner|coordinator --note <reason>` (shared session record
// design, section 2; dogfood-22 owner rulings 9 to 11): logs a hand edit
// made between steps. Under the project lock it decides in three phases
// (owner ruling 6): the log (the lock, the hold, a state with a current
// tree, that tree known), the observations (the startup worktree check,
// HEAD on the base), then the snapshot (the raw checks, something to log).
// It takes no hold, pin, grant, settle step or waiver, and never opens the
// shared ledger (owner ruling F18). Then it keeps the snapshot on the
// change's ref, reads the patch, publishes it and appends
// [`SnapshotKept(KeptAtChange)`, `ChangeRecorded`] at the position it read.
// A failure after the ref appends nothing and leaves the ref an orphan,
// and any published patch unnamed; a rerun takes a fresh op id.
import { Array as Arr, Effect, Result, Schema } from "effect"
import {
  type ChangeAuthor,
  ChangeRecorded,
  type ChangeNote,
  PathChange,
} from "../domain/change-events.ts"
import { Clients } from "../domain/clients.ts"
import { OpId, Revision } from "../domain/ids.ts"
import { KeptAtChange } from "../domain/kept-points.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { LogChange } from "../domain/session-commands.ts"
import type { OpenSession, SessionState } from "../domain/session-state.ts"
import {
  type CommandChecks,
  type SnapshotCheck,
  SnapshotObserved,
} from "../features/command-checks.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { foldSession } from "../features/session.ts"
import type { ChangeGit } from "./change-git.ts"
import {
  ownerChecks,
  presumedChecks,
  readLog,
  requireAllowed,
  requireLogPhase,
} from "./command-start.ts"
import { takeSnapshot } from "./handoff-facts.ts"
import type { SessionCapabilities } from "./session-context.ts"
import { worktreeReading } from "./worktree-reading.ts"

/**
 * The change was logged: operation `opId`, from the current tree `from` to
 * the snapshot `to`, with every differing path in git's order. `tl change`
 * prints it as its one JSON document (dogfood-22 owner ruling 11).
 */
export class ChangeLogged extends Schema.TaggedClass<ChangeLogged>()(
  "ChangeLogged",
  {
    opId: OpId,
    from: Revision,
    to: Revision,
    paths: Schema.Array(PathChange),
  },
) {}

/** The owner's options for `tl change`, decoded by the CLI. */
export interface ChangeOptions {
  /** `--by`: who made the edit. */
  readonly by: ChangeAuthor
  /** `--note`: why, one line, kept as given. */
  readonly note: ChangeNote
}

/**
 * The part of a session's context `tl change` uses (owner ruling F18): the
 * log, the lock, the state files, ids and the git work, with no ledger,
 * client or clock.
 */
export interface ChangeContext {
  readonly capabilities: Pick<
    SessionCapabilities,
    | "log"
    | "lock"
    | "stateFiles"
    | "newId"
    | "checkWorktree"
    | "handoffGit"
    | "keeper"
  > & {
    /** The change's own git work for the session's worktree. */
    readonly changeGit: (identity: RecordedGitIdentity) => ChangeGit
  }
  readonly settings: { readonly stateDir: string }
}

/**
 * Runs `tl change` (see the module comment). Fails with `CommandRefused`
 * when the rules refuse it, and with any capability's failure; nothing is
 * appended on any failure.
 */
export const logChange = (context: ChangeContext, options: ChangeOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* context.capabilities.lock
      const read = yield* readLog(context.capabilities.log)
      const { state } = foldSession(read.events)
      const admitted = yield* changeAllowed(context, read.events, state)
      const recorded = yield* recordedChange(context, options, admitted)
      yield* context.capabilities.log.append(read.position, [
        admitted.kept,
        recorded,
      ])
      return new ChangeLogged({
        opId: recorded.opId,
        from: recorded.from,
        to: recorded.to,
        paths: recorded.paths,
      })
    }),
  )

/** The path a change's patch is published at, in the state directory. */
export const changePatchPath = (
  stateDir: string,
  session: OpenSession,
  opId: OpId,
): string => `${stateDir}/${session.opened.sessionId}.${opId}.change.patch`

/**
 * The three phases of the decision, then the snapshot kept on the change's
 * ref under a fresh op id. Returns the session, the current tree, the
 * snapshot and its `SnapshotKept`.
 */
const changeAllowed = (
  context: ChangeContext,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Effect.gen(function* () {
    const command = new LogChange()
    const presumed = presumedChecks(Clients.Claude, false)
    yield* requireLogPhase(command, state, presumed)
    const checks = yield* observedChecks(context, events)
    yield* requireAllowed(command, state, checks)
    const session = yield* Effect.fromOption(openSessionOf(state))
    const current = yield* Effect.fromOption(session.currentTree)
    const snapshot = yield* takeSnapshot(context, session)
    yield* requireAllowed(command, state, {
      ...checks,
      snapshot: new SnapshotObserved({ check: snapshot }),
    })
    const opId = OpId.make(yield* context.capabilities.newId)
    const kept = yield* keptChange(context, session, opId, snapshot)
    return { session, current, snapshot, opId, kept }
  })

/**
 * The observations of phase 2: the startup worktree check and the HEAD it
 * read, with no snapshot yet.
 */
const observedChecks = (
  context: ChangeContext,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.map(worktreeReading(context, events), (worktree): CommandChecks => ({
    ...ownerChecks(Result.isSuccess(worktree.verdict), Arr.empty()),
    head: worktree.head,
  }))

/** Keeps the snapshot on `refs/tarlatan/<sessionId>/<opId>/change`. */
const keptChange = (
  context: ChangeContext,
  session: OpenSession,
  opId: OpId,
  snapshot: SnapshotCheck,
) =>
  context.capabilities.keeper(session.opened.worktree).keep(snapshot.tree, {
    sessionId: session.opened.sessionId,
    point: new KeptAtChange({ opId }),
    base: session.opened.baseRevision,
  })

/**
 * The patch read and published, and the `ChangeRecorded` that names it:
 * the paths are the snapshot's drift paths, read from the same two trees.
 */
const recordedChange = (
  context: ChangeContext,
  options: ChangeOptions,
  admitted: Effect.Success<ReturnType<typeof changeAllowed>>,
) =>
  Effect.gen(function* () {
    const { session, current, snapshot, opId } = admitted
    const git = context.capabilities.changeGit(session.opened.worktree)
    const bytes = yield* git.patch(current, snapshot.tree)
    const patchFile = changePatchPath(context.settings.stateDir, session, opId)
    const patchDigest = yield* context.capabilities.stateFiles.publish(
      patchFile,
      bytes,
    )
    return new ChangeRecorded({
      sessionId: session.opened.sessionId,
      opId,
      by: options.by,
      note: options.note,
      from: current,
      to: snapshot.tree,
      paths: snapshot.driftPaths,
      patchFile,
      patchDigest,
    })
  })
