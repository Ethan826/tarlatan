// A stopped review's handoff as `tl account` reads it (dogfood-40b2
// ruling 2): the file its `ReportRecorded` names, read once without
// blocking or following a link, at the recorded digest, and judged as
// `correct` judges it: the `Review incomplete:` marker outside fences and
// quotes (incompleteReason), then the findings block with at least one
// finding (reportedFindings). A report not recorded, a read that failed,
// no regular file, other bytes, text that is not UTF-8, no marker or no
// finding each make it unreadable, with the reason; nothing falls back to
// the editable copy or to the incomplete-findings file. Only a path
// directly in the configured state directory is read: any other is
// unreadable unopened, so a report naming a file elsewhere, or an account
// run against a copied state directory, never reads outside it. The
// finding ledger (dogfood-53) reads every review's handoff through the
// same read, up to its text, and judges the marker and block itself.
import { Effect, Option, pipe, Result, String } from "effect"
import type { ReportRecorded } from "../domain/events.ts"
import type { Findings } from "../domain/findings.ts"
import type { PathUnreadable } from "../domain/worktree-errors.ts"
import { incompleteReason } from "../format/review-incomplete.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import type { AccountStateFiles } from "./account-copies.ts"
import { reportedFindings } from "./review-incomplete-findings.ts"

/** A handoff's findings, or why the handoff is unreadable. */
export type Reported = Result.Result<Findings, string>

/** A handoff's read: its bytes, none when no regular file is there. */
type HandoffBytes = Result.Result<Option.Option<Uint8Array>, PathUnreadable>

/** Why a stopped review's handoff reads as unreadable. */
export const unreadableReasons = {
  noReport: "no report was recorded for the review",
  outside: "its path is not directly in the state directory",
  changed: "its bytes do not match the recorded digest",
  notUtf8: "it is not UTF-8",
  unmarked: "it holds no `Review incomplete:` marker",
  noFindings: "its findings block holds no finding that reads",
}

/** The state directory the account reads, and how it reads it. */
export interface StateDirectory {
  readonly files: AccountStateFiles
  readonly stateDir: string
}

/**
 * The state directory as a handoff is read from it: its regular files
 * alone. `overrule` reads a review's handoff so (dogfood-55 ruling 10).
 */
export interface HandoffDirectory {
  readonly files: Pick<AccountStateFiles, "readRegularFile">
  readonly stateDir: string
}

/**
 * The findings `report`'s handoff holds, read only when its path is
 * directly in the state directory, or why not (module comment).
 */
export const reportedIn = (
  state: StateDirectory,
  report: Option.Option<ReportRecorded>,
): Effect.Effect<Reported> =>
  Option.match(report, {
    onNone: () => Effect.succeed(Result.fail(unreadableReasons.noReport)),
    onSome: (found) =>
      Effect.map(handoffTextIn(state, found), Result.flatMap(markedFindings)),
  })

/**
 * The text of `report`'s handoff, read once at its recorded digest, only
 * when its path is directly in the state directory; or why it cannot be
 * read (a path elsewhere, a read that failed, no regular file, other bytes,
 * not UTF-8). The finding ledger reads it so too (dogfood-53).
 */
export const handoffTextIn = (
  state: HandoffDirectory,
  report: ReportRecorded,
): Effect.Effect<Result.Result<string, string>> =>
  isDirectlyIn(state.stateDir, report.handoffPath)
    ? handoffRead(state.files, report)
    : Effect.succeed(Result.fail(unreadableReasons.outside))

/** Names that never name an entry of a directory. */
const notEntryNames: ReadonlyArray<string> = [String.empty, ".", ".."]

/**
 * Whether `path` names an entry directly in `directory`: all before its
 * last `/` is the directory, and what follows is neither empty, `.` nor
 * `..`.
 */
export const isDirectlyIn = (directory: string, path: string): boolean => {
  const separator = path.lastIndexOf("/")
  return (
    separator >= 0 &&
    path.slice(0, separator) === directory &&
    !notEntryNames.includes(path.slice(separator + 1))
  )
}

/** `report`'s handoff, read once, as text at its digest. */
const handoffRead = (
  files: HandoffDirectory["files"],
  report: ReportRecorded,
): Effect.Effect<Result.Result<string, string>> =>
  Effect.map(
    Effect.result(files.readRegularFile(report.handoffPath)),
    judgedRead(report),
  )

/**
 * A handoff read judged: a read that failed, no regular file, bytes not
 * at the recorded digest, or not UTF-8 is why it is unreadable; else its
 * text.
 */
const judgedRead =
  (report: ReportRecorded) =>
  (read: HandoffBytes): Result.Result<string, string> =>
    pipe(
      Result.mapError(read, readFailure),
      Result.flatMap(presentAt(report)),
      Result.flatMap(atDigest(report.handoffSha256)),
      Result.flatMap(handoffText),
    )

/** A failed read as the reason the handoff is unreadable. */
const readFailure = (failed: PathUnreadable): string =>
  `${failed.path}: ${failed.reason}`

/** The handoff's bytes; why not when no regular file is at its path. */
const presentAt =
  (report: ReportRecorded) =>
  (bytes: Option.Option<Uint8Array>): Result.Result<Uint8Array, string> =>
    Result.fromOption(bytes, () => `no regular file at ${report.handoffPath}`)

/** `bytes` when they hash to `digest`; why not otherwise. */
const atDigest =
  (digest: string) =>
  (bytes: Uint8Array): Result.Result<Uint8Array, string> =>
    sha256Of(bytes) === digest
      ? Result.succeed(bytes)
      : Result.fail(unreadableReasons.changed)

/** The handoff's text, when it is UTF-8. */
const handoffText = (bytes: Uint8Array): Result.Result<string, string> =>
  Result.fromOption(strictUtf8(bytes), () => unreadableReasons.notUtf8)

/** The findings a marked handoff reports, as `correct` judges them. */
const markedFindings = (text: string): Reported =>
  Option.isSome(incompleteReason(text))
    ? Result.fromOption(reportedFindings(text), noFinding)
    : Result.fail(unreadableReasons.unmarked)

/** The reason when a marked handoff reports no finding that reads. */
const noFinding = (): string => unreadableReasons.noFindings
