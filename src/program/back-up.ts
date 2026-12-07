// `back-up <target> [--keep-count] --note <reason> --attest` (v0.2.0
// design, "Back-up", "The restore"; dogfood-8c): restores the worktree to
// the target's kept tree and returns the session to `AwaitingHandoff` for
// that attempt, or to `OpenNoAttempt` for `open`, as if the later attempts
// had not happened. The tree is a review's start (the tree it was given),
// an implementation's or a correction's end, or the session's open (owner
// ruling 5); a target that is the last attempt's parent restores that
// attempt's own start instead, so a change logged before it survives
// (dogfood-25 ruling 4). It runs in the order `retry` shares
// (restore-command.ts), under the project lock:
//
// 1. The hold, from the log alone, before the worktree check can fail: only
//    a held `BackUpRequested` with the same target and `keepCount` lets it
//    run; anything else is refused with `RestoreHeld` (owner ruling 7).
// 2. The rules, each judged once the one before passes: the state, the
//    target among the session's back-up targets and `--attest`, from the
//    log alone and so before a worktree check that cannot run (owner
//    finding F1); then the worktree check and the target's tree kept.
// 3. The restore's pre-check; a refusal appends nothing and fails with
//    `BackUpRefused`.
// 4. `BackUpRequested { target, tree, excludeDigest, keepCount, note }`,
//    unless a back-up is held: a rerun, or the redo after a crash, appends
//    no request and restores the held request's tree; its note is neither
//    compared nor recorded.
// 5. The restore's steps and verdict. Once a back-up to a review is
//    complete, that review's recorded findings become the session's
//    findings draft again, which puts them back in front of the owner
//    (design, "Back-up"; owner finding R1 of the correction); before the
//    result, so a failure leaves the session held for the rerun.
// 6. One result event: `BackedUp`, returned; or `BackUpIncomplete` or
//    `BackUpUnverified` with the restore's messages or reason, after which
//    the command fails with `BackUpHeld` (owner ruling 9).
//
// Nothing here launches; a later launch writes new refs under a fresh opId.
import { Effect, Match, Option, Schema } from "effect"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  type SnapshotKept,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { BackUp, type BackUpTarget } from "../domain/session-commands.ts"
import type {
  OpenSession,
  RestoreRequest,
  SessionState,
} from "../domain/session-state.ts"
import { backUpKept, keptSnapshotsIn } from "../features/kept-trees.ts"
import { recordedFindings } from "../features/rulings.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { lineOf } from "../features/session-line.ts"
import { runRestore } from "./restore-command.ts"
import type { RestoreCommand } from "./restore-command-shape.ts"
import { publishFindingsDraft } from "./review-findings.ts"
import type { SessionContext } from "./session-context.ts"
import { BackUpHeld, BackUpRefused } from "./session-errors.ts"

/** The result events after which `back-up` holds the session. */
export type BackUpHeldEvent = BackUpIncomplete | BackUpUnverified

/** The owner's options for `back-up`. */
export interface BackUpOptions {
  /** Where to return: the open, or a finished attempt by its opId. */
  readonly target: BackUpTarget
  /**
   * `--keep-count`: the corrections the back-up supersedes stay counted toward
   * the limit.
   */
  readonly keepCount: boolean
  /**
   * `--note`: why the owner backs up; the CLI refuses an empty or blank one.
   */
  readonly note: string
  /**
   * `--attest`: quiescence and inspection (decision P12); the CLI refuses
   * `back-up` without it.
   */
  readonly attest: boolean
}

/**
 * Runs `back-up` (see the module comment) and returns its `BackedUp`.
 * Fails with `CommandRefused` when the rules refuse, `BackUpRefused` when
 * the pre-check does, `BackUpHeld` after appending an incomplete or
 * unverified result, and with a capability's failure otherwise.
 */
export const backUp = (context: SessionContext, options: BackUpOptions) =>
  runRestore(context, backUpCommand(context, options))

/**
 * What `back-up` brings to the shared restore order (restore-command.ts):
 * its command, how it finds the kept tree it restores (`keptTargetOf`),
 * its held and fresh request, its result events and its errors. Exported
 * so C9's property asks the request this command would run for at every
 * generated prefix (finding F4 of review mxdipt2p-ex8mkr).
 */
export const backUpCommand = (
  context: SessionContext,
  options: BackUpOptions,
): RestoreCommand<
  BackUpRequested,
  BackedUp,
  BackUpHeldEvent,
  BackUpRefused,
  BackUpHeld
> => ({
  command: new BackUp({
    target: options.target,
    keepCount: options.keepCount,
  }),
  attested: options.attest,
  kept: (events, state) => keptTargetOf(events, state, options.target),
  keptChecks: (kept) => ({ keptStart: Option.none(), keptTarget: kept }),
  heldOf: heldBackUp,
  requestOf: (session, _state, kept) =>
    Option.some(requestOf(session, kept, options)),
  restored: ({ sessionId, target }) => new BackedUp({ sessionId, target }),
  onRestored: (session, done) =>
    republishFindings(context, session, done.target),
  incomplete: ({ sessionId, target }, { paths, messages }): BackUpHeldEvent =>
    new BackUpIncomplete({ sessionId, target, paths, messages }),
  unverified: ({ sessionId, target }, { reason }): BackUpHeldEvent =>
    new BackUpUnverified({ sessionId, target, reason }),
  refused: (refusal) => new BackUpRefused({ refusal }),
  holding: (event) => new BackUpHeld({ event }),
})

/**
 * The open session's kept snapshot of the tree a back-up to `target`
 * restores, if it was kept: what `back-up`'s rules read as `keptTarget`
 * and its request records, and what `next` reads for the same verdict
 * (dogfood-14 owner ruling 1). Features' `backUpKept` decides it from the
 * session's line folded from `events`: the start of the line's last
 * attempt when `target` is its parent (dogfood-25 owner ruling 4).
 */
export const keptTargetOf = (
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
  target: BackUpTarget,
): Option.Option<SnapshotKept> =>
  Option.flatMap(
    Option.product(openSessionOf(state), lineOf(events)),
    ([session, line]) =>
      backUpKept(session, line, target, keptSnapshotsIn(events)),
  )

/**
 * Puts a review target's findings back in front of the owner (v0.2.0
 * design, "Back-up"; owner finding R1 of the correction): the findings
 * the review recorded become the session's draft again, replacing a later
 * review's, so the owner edits them into the file the next `correct`
 * reads. Nothing for the open, an implementation or a correction, nor for
 * a review that recorded no findings (one run before dogfood-6).
 */
const republishFindings = (
  context: SessionContext,
  session: OpenSession,
  target: BackUpTarget,
) =>
  Option.match(targetFindings(session, target), {
    onNone: () => Effect.void,
    onSome: ({ reviewOpId, findings }) =>
      publishFindingsDraft(context, session, reviewOpId, findings),
  })

/**
 * The findings `target` recorded in `session` with its op, which the draft
 * names (dogfood-14 owner ruling 7), when it is a review that recorded them.
 */
const targetFindings = (
  session: OpenSession,
  target: BackUpTarget,
): Option.Option<{ readonly reviewOpId: OpId; readonly findings: Findings }> =>
  Match.valueTags(target, {
    BackUpToOpen: () => Option.none(),
    BackUpToAttempt: (to) =>
      Option.map(recordedFindings(session, to.opId), (findings) => ({
        reviewOpId: to.opId,
        findings,
      })),
  })

/** The back-up request a held restore is, if it is a back-up's. */
const heldBackUp = (request: RestoreRequest): Option.Option<BackUpRequested> =>
  Schema.is(BackUpRequested)(request) ? Option.some(request) : Option.none()

/**
 * A fresh request to restore `kept`, with the owner's target, keep-count and
 * note.
 */
const requestOf = (
  session: OpenSession,
  kept: SnapshotKept,
  options: BackUpOptions,
): BackUpRequested =>
  new BackUpRequested({
    sessionId: session.opened.sessionId,
    target: options.target,
    tree: kept.tree,
    excludeDigest: kept.excludeDigest,
    keepCount: options.keepCount,
    note: options.note,
  })
