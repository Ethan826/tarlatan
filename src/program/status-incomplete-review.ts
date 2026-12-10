// What `status` shows of a review its reviewer stopped (dogfood-32 ruling
// 4): the open session's latest review, when it stands on the line
// recorded with an unusable outcome, `Unclassified`, `Crashed`,
// `RateLimited` or `MaxTurns` alike (Features' `stoppedReviewAt`; owner
// ruling R8 of dogfood-33), and its recorded
// handoff, read once and at its recorded digest, holds the
// `Review incomplete:` marker outside code and quotes before a findings
// block that decodes. Then the reviewer's reason, its first 300
// characters, the recovery, a back-up to the step before the review, and,
// when that block holds a finding, the file the launch kept them in
// beside the handoff (owner ruling R3 of dogfood-33), named only when
// lstat finds a regular file there, not a link (owner ruling R5). Then,
// only with that file named, the recovery also names the correction from
// it (dogfood-34 ruling 9, `withFindingsRecovery`).
// None after a later review or a back-up, with no session open, or when
// the handoff is missing, unreadable, changed or not UTF-8. No event
// records it. The launch also judges the client's own end, which the log
// does not keep; status reads the handoff alone, as the ruling says.
// That one read also judges the handoff's `handoffIntact` (F4 of review
// mxg5wfhv-semdxg), so one report never shows the recovery beside a
// handoff it judged changed.
import { Array as Arr, Boolean as Bool, Effect, Option, Result } from "effect"
import type { IncompleteReviewReport } from "../domain/incomplete-review.ts"
import type { ReportRecorded } from "../domain/session-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  type StoppedReviewAt,
  stoppedReviewAt,
} from "../features/review-stopped.ts"
import type { SessionLine } from "../features/session-line-model.ts"
import { decodeFindingsBlock } from "../format/findings.ts"
import {
  sessionReviewRecovery,
  sessionReviewRecoveryFrom,
  shownIncompleteReason,
} from "../format/incomplete-notice.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { incompleteFindingsBeside } from "./attempt-files.ts"
import type { RecordedDigests } from "./recorded-files.ts"
import { reportedFindings } from "./review-incomplete-findings.ts"

/** The open session with its line, as status folds them. */
export interface OpenLine {
  readonly session: OpenSession
  readonly line: SessionLine
}

/** A stopped review on the line with its recorded report. */
interface StoppedReport {
  readonly at: StoppedReviewAt
  readonly report: ReportRecorded
}

/** What status shows: an incomplete review, or none. */
export type IncompleteReviewShown = Option.Option<IncompleteReviewReport>

/** The state files' read, all status may do with them. */
export type StateFileReader = Pick<StateFiles, "read">

/** What the handoff's read needs of status's context: its state files. */
export interface HandoffReading {
  readonly capabilities: { readonly stateFiles: StateFileReader }
}

/**
 * The stopped review's handoff as one `status` read it: the review on the
 * line, its recorded report and the one read of the handoff's bytes, or
 * that read's failure (F4 of review mxg5wfhv-semdxg). The incomplete
 * review and the handoff's integrity are both judged from this read.
 */
export interface StoppedHandoff extends StoppedReport {
  readonly read: Result.Result<Uint8Array, StateFileFailed>
}

/**
 * The open session's stopped review on the line of `reads` with its
 * handoff read once through the context's state files; none when the
 * line's latest review is not one (module comment). Never fails: a read
 * that fails is kept as its failure.
 */
export const stoppedHandoffOf = (
  context: HandoffReading,
  reads: { readonly openLine: Option.Option<OpenLine> },
): Effect.Effect<Option.Option<StoppedHandoff>> =>
  Option.match(Option.flatMap(reads.openLine, stoppedReport), {
    onNone: () => Effect.succeed(Option.none()),
    onSome: handoffRead(context.capabilities.stateFiles),
  })

/**
 * `digests` with the stopped review's handoff judged by `stopped`'s one
 * read: that read's digest, or its failure, for the handoff's path, and
 * `digests` for every other path. Status's integrity lists judge by it,
 * and `next` passes it to its own predicates, so the recovery shown and
 * `handoffIntact` come from the same read.
 */
export const withStoppedHandoff = (
  digests: RecordedDigests,
  stopped: Option.Option<StoppedHandoff>,
): RecordedDigests =>
  Option.match(stopped, {
    onNone: () => digests,
    onSome: (handoff) => ({
      digestOf: (path) =>
        Bool.match(path === handoff.report.handoffPath, {
          onFalse: () => digests.digestOf(path),
          onTrue: () => Effect.fromResult(Result.map(handoff.read, sha256Of)),
        }),
    }),
  })

/**
 * The incomplete review `status` shows for `stopped`, from its one read
 * of the handoff: none as the module comment says, a read that failed
 * included.
 */
export const incompleteReviewFrom = (
  stopped: Option.Option<StoppedHandoff>,
): IncompleteReviewShown =>
  Option.flatMap(stopped, (handoff) =>
    shownFrom(handoff)(
      Option.filter(
        Result.getSuccess(handoff.read),
        atDigest(handoff.report.handoffSha256),
      ),
    ),
  )

/**
 * `shown` with its findings file kept only when `present`, lstat's answer,
 * finds a regular file at that path (owner ruling R5 of dogfood-33): a
 * missing file, a link or anything else names none. Asks nothing when
 * there is no review or no file to name.
 */
export const presentFindingsFile =
  (present: (path: string) => Effect.Effect<boolean>) =>
  (shown: IncompleteReviewShown): Effect.Effect<IncompleteReviewShown> =>
    Effect.transposeOption(Option.map(shown, withFileIfPresent(present)))

/**
 * `shown` with its recovery naming both recoveries when it still names its
 * findings file after {@link presentFindingsFile}'s check (dogfood-34
 * ruling 9; task review F6): a correction from that file, then the back-up
 * to `stopped`'s target (Format's `sessionReviewRecoveryFrom`). With no
 * file, a file removed or a link in its place, the recovery is the back-up
 * alone, as before.
 */
export const withFindingsRecovery =
  (stopped: Option.Option<StoppedHandoff>) =>
  (shown: IncompleteReviewShown): IncompleteReviewShown =>
    Option.map(Option.product(shown, stopped), bothRecoveries)

/** `report` with the recovery through its file and `handoff`'s target. */
const bothRecoveries = ([report, handoff]: readonly [
  IncompleteReviewReport,
  StoppedHandoff,
]): IncompleteReviewReport => ({
  ...report,
  recovery: sessionReviewRecoveryFrom(handoff.at.target, report.findingsFile),
})

/** The line's stopped review with its `ReportRecorded`, if both exist. */
const stoppedReport = (open: OpenLine): Option.Option<StoppedReport> =>
  Option.flatMap(stoppedReviewAt(open.line), reportOf(open.session))

/** The stopped review `at` with its report among `session`'s. */
const reportOf =
  (session: OpenSession) =>
  (at: StoppedReviewAt): Option.Option<StoppedReport> =>
    Option.map(Arr.findFirst(session.reports, ofOp(at)), pairedWith(at))

/** Whether a report is the stopped review's. */
const ofOp = (at: StoppedReviewAt) => (report: ReportRecorded) =>
  report.opId === at.opId

/** The stopped review `at` with `report`. */
const pairedWith =
  (at: StoppedReviewAt) =>
  (report: ReportRecorded): StoppedReport => ({ at, report })

/** `found` with its handoff read once, or that read's failure. */
const handoffRead =
  (stateFiles: StateFileReader) =>
  (found: StoppedReport): Effect.Effect<Option.Option<StoppedHandoff>> =>
    Effect.map(
      Effect.result(stateFiles.read(found.report.handoffPath)),
      (read) => Option.some({ ...found, read }),
    )

/** Whether bytes have the recorded digest. */
const atDigest = (sha256: string) => (bytes: Uint8Array) =>
  sha256Of(bytes) === sha256

/** What status shows for the stopped review `stopped` from its bytes. */
const shownFrom =
  (stopped: StoppedReport) =>
  (bytes: Option.Option<Uint8Array>): IncompleteReviewShown =>
    Option.flatMap(Option.flatMap(bytes, strictUtf8), shownFor(stopped))

/**
 * The report for a handoff `text` of the stopped review `stopped`: the
 * marker's reason when the findings block decodes, shown, with the
 * recovery through its back-up target and its incomplete-findings file
 * when the block holds a finding.
 */
const shownFor =
  (stopped: StoppedReport) =>
  (text: string): IncompleteReviewShown =>
    Option.map(
      Option.filter(incompleteReason(text), () =>
        Result.isSuccess(decodeFindingsBlock(text)),
      ),
      (reason) => ({
        opId: stopped.at.opId,
        reason: shownIncompleteReason(reason),
        recovery: sessionReviewRecovery(stopped.at.target),
        findingsFile: Option.as(
          reportedFindings(text),
          findingsFileOf(stopped.report),
        ),
      }),
    )

/** The incomplete-findings file of the review `report` records. */
const findingsFileOf = (report: ReportRecorded): string =>
  incompleteFindingsBeside(report.handoffPath, report.sessionId, report.opId)

/** `report` with its findings file kept only when `present` finds it. */
const withFileIfPresent =
  (present: (path: string) => Effect.Effect<boolean>) =>
  (report: IncompleteReviewReport): Effect.Effect<IncompleteReviewReport> =>
    Effect.map(
      Effect.transposeOption(Option.map(report.findingsFile, fileIf(present))),
      (file) => ({ ...report, findingsFile: Option.flatten(file) }),
    )

/** `path` when `present` finds a regular file there; none otherwise. */
const fileIf =
  (present: (path: string) => Effect.Effect<boolean>) => (path: string) =>
    Effect.map(present(path), (regular) =>
      Option.liftPredicate(path, () => regular),
    )
