// The open session's finding ledger as `status` and `next` read it
// (dogfood-54): built by the function `tl account` builds it with
// (`sessionLedger`, ruling 4), over the events of the one log read status
// adopts, through the read-only context's reads of the state directory
// (ruling 9), with no correction read reused, so the directory is listed
// once when a correction's review has findings and never otherwise. With
// no session open it reads nothing and is empty.
//
// One read, one answer (ruling 7): before status reads any handoff, each
// handoff the ledger needs whose path is directly in the state directory
// is read once, without blocking or following a link. Where that read
// gives a regular file's bytes, the integrity lists, the stopped-review
// reading and the ledger all judge those bytes. Where it fails, that
// failure is the run's one answer too (owner ruling R6): every reader gets
// it and none reads again. Where it gives none (a link, a FIFO, no file),
// status's own reads run as before, and the ledger judges the handoff
// unreadable, as the account does.
import { Array as Arr, Effect, Option, Result } from "effect"
import type { LoggedEvent, ReportRecorded } from "../domain/events.ts"
import {
  emptyFindingLedger,
  type FindingLedgerReport,
} from "../domain/finding-ledger-report.ts"
import type { PathUnreadable } from "../domain/worktree-errors.ts"
import type { SessionSpan } from "../features/account-session.ts"
import {
  ledgerHandoffReports,
  openSpanOf,
} from "../features/finding-ledger-session.ts"
import { StateFileFailed } from "../runtime/state-file-failure.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import type { AccountStateFiles } from "./account-copies.ts"
import { isDirectlyIn } from "./account-handoff.ts"
import { sessionLedger } from "./account-ledger-reads.ts"
import type { RecordedDigests } from "./recorded-files.ts"
import type { StatusContext } from "./status-context.ts"

/** One handoff read once: its path, and its bytes, none, or the failure. */
export interface HandoffOnce {
  readonly path: string
  readonly read: Result.Result<Option.Option<Uint8Array>, PathUnreadable>
}

/**
 * What status reads for the ledger before anything else: the open
 * session's span, none with none open, and each handoff the ledger reads,
 * read once.
 */
export interface LedgerHandoffs {
  readonly span: Option.Option<SessionSpan>
  readonly handoffs: ReadonlyArray<HandoffOnce>
}

/**
 * The open session's span in `logged` and each handoff its ledger reads,
 * read once through `context`'s state directory (module comment).
 */
export const ledgerHandoffReads = (
  context: StatusContext,
  logged: ReadonlyArray<LoggedEvent>,
): Effect.Effect<LedgerHandoffs> => {
  const span = openSpanOf(logged)
  const { files, stateDir } = context.capabilities.stateDirectory
  const paths = Arr.dedupe(
    Arr.filter(Arr.map(reportsOf(span), handoffPathOf), (path) =>
      isDirectlyIn(stateDir, path),
    ),
  )
  return Effect.map(Effect.forEach(paths, readOnce(files)), (handoffs) => ({
    span,
    handoffs,
  }))
}

/**
 * `context` with its state files' `read` and `readIfPresent` answered by
 * `once` for each handoff it read as a regular file or failed to read;
 * every other path is read as before.
 */
export const readingOnce = (
  context: StatusContext,
  once: LedgerHandoffs,
): StatusContext => {
  const { stateFiles } = context.capabilities
  return {
    ...context,
    capabilities: {
      ...context.capabilities,
      stateFiles: {
        read: (path) =>
          Option.match(answerAt(once, path), {
            onNone: () => stateFiles.read(path),
            onSome: Effect.fromResult,
          }),
        readIfPresent: (path) =>
          Option.match(answerAt(once, path), {
            onNone: () => stateFiles.readIfPresent(path),
            onSome: (answer) =>
              Effect.map(Effect.fromResult(answer), Option.some),
          }),
      },
    },
  }
}

/**
 * `digests` with each handoff `once` read as a regular file judged by the
 * digest of that read, and each it failed to read by that failure; every
 * other path by `digests`.
 */
export const digestsOnce = (
  digests: RecordedDigests,
  once: LedgerHandoffs,
): RecordedDigests => ({
  digestOf: (path) =>
    Option.match(answerAt(once, path), {
      onNone: () => digests.digestOf(path),
      onSome: (answer) => Effect.map(Effect.fromResult(answer), sha256Of),
    }),
})

/**
 * The open session's ledger and the problems of its scan, its handoffs
 * judged by `once`'s reads (module comment); empty with no session open.
 */
export const openFindingLedger = (
  context: StatusContext,
  once: LedgerHandoffs,
): Effect.Effect<FindingLedgerReport> => {
  const { files, stateDir } = context.capabilities.stateDirectory
  return Option.match(once.span, {
    onNone: () => Effect.succeed(emptyFindingLedger()),
    onSome: (span) =>
      sessionLedger(
        { files: filesReadOnce(files, once), stateDir },
        span,
        Arr.empty(),
      ),
  })
}

/** The reports whose handoffs the ledger of `span` reads; none without. */
const reportsOf = (
  span: Option.Option<SessionSpan>,
): ReadonlyArray<ReportRecorded> =>
  Option.match(span, {
    onNone: () => Arr.empty(),
    onSome: ledgerHandoffReports,
  })

/** A report's handoff path. */
const handoffPathOf = (report: ReportRecorded): string => report.handoffPath

/** The handoff at `path` read once through `files`, kept with its path. */
const readOnce =
  (files: AccountStateFiles) =>
  (path: string): Effect.Effect<HandoffOnce> =>
    Effect.map(Effect.result(files.readRegularFile(path)), (read) => ({
      path,
      read,
    }))

/** The read `once` made of `path`, when it read it. */
const readOf = (
  once: LedgerHandoffs,
  path: string,
): Option.Option<HandoffOnce> =>
  Arr.findFirst(once.handoffs, (handoff) => handoff.path === path)

/**
 * The answer `once` gives every reader of `path`: the bytes of the regular
 * file it read there, or its failure as a state file read's; none when it
 * did not read `path` or found no regular file there.
 */
const answerAt = (
  once: LedgerHandoffs,
  path: string,
): Option.Option<Result.Result<Uint8Array, StateFileFailed>> =>
  Option.flatMap(
    readOf(once, path),
    (handoff): Option.Option<Result.Result<Uint8Array, StateFileFailed>> =>
      Result.match(handoff.read, {
        onFailure: (failure) =>
          Option.some(Result.fail(stateFileFailed(failure))),
        onSuccess: Option.map((bytes) => Result.succeed(bytes)),
      }),
  )

/** A failed read of a handoff as a state file's, with the same reason. */
const stateFileFailed = (failure: PathUnreadable): StateFileFailed =>
  new StateFileFailed({ path: failure.path, reason: failure.reason })

/**
 * `files` with each handoff `once` read answered by that read, whatever
 * it gave; every other path read as before.
 */
const filesReadOnce = (
  files: AccountStateFiles,
  once: LedgerHandoffs,
): AccountStateFiles => ({
  ...files,
  readRegularFile: (path) =>
    Option.match(readOf(once, path), {
      onNone: () => files.readRegularFile(path),
      onSome: (handoff) => Effect.fromResult(handoff.read),
    }),
})
