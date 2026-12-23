// What the handoff commands (`review`, `correct`, `close --finished`)
// read before they decide (plan "Commands and their prerequisites",
// "Quiescence, inspection and snapshots", "Snapshot identity and raw
// checks"). The rules are checked first with the snapshot awaited, which
// no snapshot rule judges (dogfood-22 owner ruling 6), so that a command
// refused for its attestation, its state or its reports stages nothing.
// Only then
// does `takeSnapshot` run the attribute-source check again and stage the
// worktree, and the rules are checked again with the snapshot taken. The
// staged candidate's own attribute files are judged before any client
// gets it (batch review B07).
import { Array as Arr, Effect, Option, Schema } from "effect"
import type { PathChange } from "../domain/change-events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import type { ReportRecorded } from "../domain/session-events.ts"
import {
  AwaitingHandoff,
  type OpenSession,
  type SessionAttempt,
  type SessionState,
} from "../domain/session-state.ts"
import type { SnapshotRefused } from "../domain/snapshot.ts"
import {
  type SnapshotCheck,
  SnapshotAwaited,
} from "../features/command-checks.ts"
import { onCurrentLine } from "../features/session-line-walk.ts"
import { type SessionLine } from "../features/session-line-model.ts"
import { openSessionOf } from "../features/session-phases.ts"
import type { HandoffFacts } from "./launch-plan.ts"
import {
  digestsOf,
  fileIntact,
  type RecordedDigests,
  recordedText,
} from "./recorded-files.ts"
import type { SessionCapabilities, SessionContext } from "./session-context.ts"
import { pathChangesBetween } from "./path-changes.ts"
import { RecordedFileChanged } from "./session-errors.ts"
import type { HandoffGit } from "./session-git.ts"

/**
 * The facts of a handoff command before anything is staged: the owner's
 * `attest`, whether the session's reports are intact, and the snapshot
 * awaited, which no rule judges until it is taken (dogfood-22 owner ruling
 * 6). No stopped review's handoff is read here; `correct` adds that fact
 * (stopped-review-observed.ts; dogfood-34 ruling 2).
 */
export const handoffFacts = (
  context: SessionContext,
  state: SessionState,
  attest: boolean,
) => handoffFactsBy(digestsOf(context), state, attest)

/**
 * {@link handoffFacts} with the reports judged by `digests`: `correct`
 * passes digests that answer a stopped review's handoff by the one read
 * its fact comes from (F1 of review mxgu14uj-is0agc).
 */
export const handoffFactsBy = (
  digests: RecordedDigests,
  state: SessionState,
  attest: boolean,
) =>
  Effect.map(
    Option.match(openSessionOf(state), {
      onNone: () => Effect.succeed(true),
      onSome: (session) => reportsIntact(digests, session),
    }),
    (intact): HandoffFacts => ({
      attested: attest,
      reportsIntact: intact,
      snapshot: new SnapshotAwaited(),
      stoppedReview: Option.none(),
    }),
  )

/**
 * Step 2 of the write protocol: the attribute-source check again (plan
 * B11c, through the pinned runner), then the snapshot from the session's
 * base revision. A snapshot the raw checks refuse is a check that did not
 * pass, which the rules then refuse; any other failure stops the command.
 * A snapshot that passed and differs from the session's current tree
 * carries every differing path (dogfood-22 owner ruling 7), read with `git
 * diff-tree -r -z --no-renames <current> <snapshot>` through the pinned
 * runner (`pathChangesBetween`); a failed run, a non-zero exit or output
 * that does not decode stops the command with `ChangedPathsUnread`, nothing
 * kept or appended.
 *
 * A snapshot that passes is the candidate a client would get, so its own
 * tree is judged by the same attribute rule (batch review B07): its root
 * and nested `.gitattributes` blobs are read with `git cat-file` and
 * judged from their contents, no candidate filter runs, and a refusal
 * stops the command with `AttributeSourcesRefused` before any client
 * gets the candidate. A failed read with nothing read refused stops it
 * with `AttributeSourcesUnread` instead (owner ruling on B11c and R01).
 */
export const takeSnapshot = (
  context: { readonly capabilities: Pick<SessionCapabilities, "handoffGit"> },
  session: OpenSession,
) =>
  Effect.gen(function* () {
    const git = context.capabilities.handoffGit(session.opened.worktree)
    const base = session.opened.baseRevision
    yield* git.checkAttributes(base)
    const taken = yield* git.snapshot(base).pipe(
      Effect.tap((tree) => git.checkAttributes(tree)),
      Effect.map((tree): SnapshotCheck => passedCheck(tree, Arr.empty())),
      Effect.catchTag("SnapshotRefused", (refused) =>
        Effect.succeed(refusedCheck(refused)),
      ),
    )
    return yield* withDriftPaths(git, session, taken)
  })

/** The handoff the state awaits, if it awaits one. */
export const awaitedHandoff = (
  state: SessionState,
): Option.Option<AwaitingHandoff> =>
  Schema.is(AwaitingHandoff)(state) ? Option.some(state) : Option.none()

/**
 * Whether every finished attempt of the session has its report recorded
 * for this session, with both files present at their recorded hashes by
 * `digests`. A report recorded for another session does not count. It
 * needs only the files' digests, so `next` asks it over the digests
 * `status` judged (dogfood-14 owner ruling 1, review 3 F3).
 */
export const reportsIntact = (digests: RecordedDigests, session: OpenSession) =>
  Effect.map(
    Effect.forEach(Arr.filter(session.attempts, isFinished), (attempt) =>
      Option.match(reportOf(session, attempt.intent.opId), {
        onNone: () => Effect.succeed(false),
        onSome: (report) => reportFilesIntact(digests, report),
      }),
    ),
    Arr.every((intact) => intact),
  )

/** The report recorded for attempt `opId` in the session. */
export const reportOf = (
  session: OpenSession,
  opId: OpId,
): Option.Option<ReportRecorded> =>
  Arr.findLast(session.reports, (report) => report.opId === opId)

/**
 * The handoff text of attempt `opId`, read from its recorded file. Fails
 * with {@link RecordedFileChanged} when the report or its file is missing
 * or changed.
 */
export const handoffTextOf = (
  context: SessionContext,
  session: OpenSession,
  opId: OpId,
) =>
  Effect.flatMap(
    Effect.fromOption(
      reportOf(session, opId),
      () => new RecordedFileChanged({ path: opId }),
    ),
    (report) => recordedText(context, report.handoffPath, report.handoffSha256),
  )

/**
 * The latest finished implementer or corrector attempt on the session's
 * current line (dogfood-8b owner ruling 4): the one a review or a
 * correction follows. After a back-up or a retry it follows the line, not
 * log order, so a superseded or withdrawn edit is never it.
 */
export const lastEdit = (
  session: OpenSession,
  line: SessionLine,
): Option.Option<SessionAttempt> => {
  const isCurrent = onCurrentLine(line)
  return Arr.findLast(
    session.attempts,
    (attempt) =>
      isCurrent(attempt.intent.opId) &&
      isFinished(attempt) &&
      attempt.intent.step.role !== Roles.Reviewer,
  )
}

/** Whether an attempt has its `Finished`. */
const isFinished = (attempt: SessionAttempt): boolean =>
  Option.isSome(attempt.finished)

/** Whether both of a report's files are intact. */
const reportFilesIntact = (digests: RecordedDigests, report: ReportRecorded) =>
  Effect.zipWith(
    fileIntact(digests, report.rawPath, report.rawSha256),
    fileIntact(digests, report.handoffPath, report.handoffSha256),
    (raw, handoff) => raw && handoff,
  )

/** A snapshot the raw checks refused, as a check that did not pass. */
const refusedCheck = (refused: SnapshotRefused): SnapshotCheck => ({
  tree: refused.tree,
  passedRawChecks: false,
  driftPaths: Arr.empty(),
})

/**
 * `taken` with its drift paths when it passed and differs from the
 * session's current tree; as it is otherwise.
 */
const withDriftPaths = (
  git: HandoffGit,
  session: OpenSession,
  taken: SnapshotCheck,
) =>
  Option.match(
    Option.filter(
      session.currentTree,
      (current) => taken.passedRawChecks && current !== taken.tree,
    ),
    {
      onNone: () => Effect.succeed(taken),
      onSome: (current) =>
        Effect.map(
          pathChangesBetween(git, current, taken.tree),
          (paths): SnapshotCheck => passedCheck(taken.tree, paths),
        ),
    },
  )

/** A snapshot that passed the raw checks, with its drift paths. */
const passedCheck = (
  tree: Revision,
  driftPaths: ReadonlyArray<PathChange>,
): SnapshotCheck => ({ tree, passedRawChecks: true, driftPaths })
