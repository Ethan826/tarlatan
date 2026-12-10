// What Program observes of a stopped review's handoff before `correct` is
// decided (dogfood-34 rulings 1 and 2; task review F2 and F3): only when the
// awaited step is a review with an unusable outcome (Features'
// `unusableReviewAwaited`), its recorded handoff is read once, through
// `readIfPresent`, so a missing file stays apart from a read that failed.
// That one read answers everything asked of the handoff (F1 and F2 of
// review mxgu14uj-is0agc): the rules' fact, judged at the recorded digest
// (no marker outside fences and quotes, `NotStoppedReview`; the marker and
// a findings block with at least one finding, `StoppedWithFindings`, with
// the reason; the marker and an empty, missing or undecodable block,
// `StoppedWithoutFindings`, with the back-up recovery `status` prints), the
// handoff's digest for `reportsIntact`, and, for `status`, its own read of
// the line's stopped review when that is the same handoff. A handoff
// missing or not at its digest gives no fact and is not intact; any other
// failed read is kept, and `correct` fails with its `StateFileFailed` (as
// `ownerFindings` does) while `next` names it on the `correct` line. The
// marker is judged by `incompleteReason` and the findings by
// `reportedFindings`, as the notice judges them.
import { Array as Arr, Effect, Option, Result } from "effect"
import type { ReportRecorded } from "../domain/session-events.ts"
import type { AwaitingHandoff, SessionState } from "../domain/session-state.ts"
import { unusableReviewAwaited } from "../features/session-phases.ts"
import {
  type StoppedReviewFact,
  stoppedReasonOf,
} from "../features/stopped-review-fact.ts"
import { StateFileFailed } from "../runtime/state-file-failure.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import type { RecordedDigests } from "./recorded-files.ts"
import { stoppedFactOfBytes } from "./stopped-review-judged.ts"

/** What the observation reads the handoff with. */
export interface StoppedReviewReader {
  readonly capabilities: {
    readonly stateFiles: Pick<StateFiles, "readIfPresent">
  }
}

/**
 * The awaited unusable review's handoff as read once: the review, its
 * recorded report, and the read's bytes (none when no file was there) or
 * its failure.
 */
export interface StoppedHandoffRead {
  readonly awaiting: AwaitingHandoff
  readonly report: ReportRecorded
  readonly read: Result.Result<Option.Option<Uint8Array>, StateFileFailed>
}

/**
 * The observation: none when the awaited step is no unusable review or
 * that review has no recorded report, so nothing was read.
 */
export type StoppedReading = Option.Option<StoppedHandoffRead>

/** Nothing read: the reading of every launch but `correct`. */
export const nothingRead: Effect.Effect<StoppedReading> = Effect.succeed(
  Option.none(),
)

/**
 * What `next` shows for `correct` of the reading: the fact, none when none
 * was judged, or the failure of a read that failed for a reason other than
 * a missing file.
 */
export type StoppedReviewSeen = Result.Result<
  Option.Option<StoppedReviewFact>,
  StateFileFailed
>

/** The reason given for a recorded handoff with no file at its path. */
const missingReason = "no file at the recorded path"

/**
 * Reads the awaited unusable review's handoff in `state`, once, through
 * `readIfPresent` (see the module comment); reads nothing in any other
 * state. Never fails: a failed read is kept in the reading.
 */
export const stoppedReadingOf = (
  context: StoppedReviewReader,
  state: SessionState,
): Effect.Effect<StoppedReading> =>
  Effect.transposeOption(
    Option.map(
      Option.flatMap(unusableReviewAwaited(state), withReport),
      readOnce(context),
    ),
  )

/** `found`'s handoff read once, with the read's bytes or its failure. */
const readOnce =
  (context: StoppedReviewReader) =>
  (found: Omit<StoppedHandoffRead, "read">) => {
    const { readIfPresent } = context.capabilities.stateFiles
    return Effect.map(
      Effect.result(readIfPresent(found.report.handoffPath)),
      (read): StoppedHandoffRead => ({ ...found, read }),
    )
  }

/**
 * The fact the rules judge from `reading`: the handoff's, when a file was
 * read at its recorded digest; none otherwise.
 */
export const stoppedFactOf = (
  reading: StoppedReading,
): Option.Option<StoppedReviewFact> =>
  Option.flatMap(reading, (handoff) =>
    Option.map(intactBytes(handoff), (bytes) =>
      stoppedFactOfBytes(handoff.awaiting.session, bytes),
    ),
  )

/** Fails with the read's `StateFileFailed` when the read failed. */
export const requireStoppedRead = (
  reading: StoppedReading,
): Effect.Effect<void, StateFileFailed> =>
  Option.match(readFailureOf(reading), {
    onNone: () => Effect.void,
    onSome: (failure) => Effect.fail(failure),
  })

/** What `next` shows for `correct` of `reading` ({@link StoppedReviewSeen}). */
export const stoppedReviewSeen = (reading: StoppedReading): StoppedReviewSeen =>
  Option.match(readFailureOf(reading), {
    onNone: () => Result.succeed(stoppedFactOf(reading)),
    onSome: (failure) => Result.fail(failure),
  })

/**
 * `digests` with the handoff `reading` read judged by that read: its
 * digest, or a failure when it failed or found no file, so it is not
 * intact; every other path by `digests`.
 */
export const digestsWithStopped = (
  digests: RecordedDigests,
  reading: StoppedReading,
): RecordedDigests => ({
  digestOf: (path) =>
    Option.match(answeredBy(reading, path), {
      onNone: () => digests.digestOf(path),
      onSome: (read) => Effect.fromResult(Result.map(read, sha256Of)),
    }),
})

/**
 * `stateFiles`' `read` with the handoff `reading` read answered by that
 * read, a missing file as a failure, as `read` gives it; every other path
 * read as before. `status` reads the line's stopped review through it, so
 * the awaited review's handoff is read once.
 */
export const readerReusing = (
  stateFiles: Pick<StateFiles, "read">,
  reading: StoppedReading,
): Pick<StateFiles, "read"> => ({
  read: (path) =>
    Option.match(answeredBy(reading, path), {
      onNone: () => stateFiles.read(path),
      onSome: (read) => Effect.fromResult(read),
    }),
})

/**
 * What the correction brief takes from `stopped`, the fact the rules
 * judged: the reviewer's reason when the review stopped with findings
 * (dogfood-34 ruling 8), and nothing otherwise, so the brief after a
 * review that asked for changes is as before, byte for byte.
 */
export const stoppedBriefInput = (
  stopped: Option.Option<StoppedReviewFact>,
): { readonly stoppedReason?: string } =>
  Option.match(stoppedReasonOf(stopped), {
    onNone: () => ({}),
    onSome: (stoppedReason) => ({ stoppedReason }),
  })

/** `awaiting` with the report recorded for it, if one was. */
const withReport = (awaiting: AwaitingHandoff) =>
  Option.map(
    Arr.findLast(
      awaiting.session.reports,
      (report) => report.opId === awaiting.opId,
    ),
    (report) => ({ awaiting, report }),
  )

/** The read's failure, when it failed. */
const readFailureOf = (reading: StoppedReading) =>
  Option.flatMap(reading, (handoff) => Result.getFailure(handoff.read))

/**
 * The read of `path` when `reading` read it: its bytes, or a failure
 * when it failed or found no file.
 */
const answeredBy = (reading: StoppedReading, path: string) =>
  Option.map(
    Option.filter(reading, (handoff) => handoff.report.handoffPath === path),
    bytesOrFailure,
  )

/** The handoff's bytes, a missing file as a `StateFileFailed`. */
const bytesOrFailure = (
  handoff: StoppedHandoffRead,
): Result.Result<Uint8Array, StateFileFailed> =>
  Result.flatMap(handoff.read, (bytes) =>
    Result.fromOption(
      bytes,
      () =>
        new StateFileFailed({
          path: handoff.report.handoffPath,
          reason: missingReason,
        }),
    ),
  )

/** The handoff's bytes when a file was read at its recorded digest. */
const intactBytes = (handoff: StoppedHandoffRead) =>
  Option.filter(
    Option.flatten(Result.getSuccess(handoff.read)),
    (bytes) => sha256Of(bytes) === handoff.report.handoffSha256,
  )
