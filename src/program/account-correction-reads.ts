// What `tl account` reads for each correction it shows (dogfood-40b2
// rulings 1 and 2): the findings the correction could answer, as its
// review's `FindingsRecorded` holds them, or after a stopped review as its
// handoff reports them at the recorded digest (account-handoff.ts), never
// the editable copy; and the copy whose bytes hash to the approved digest
// (account-copies.ts), judged by dogfood-40a's contract against the
// headings the draft renders for those findings, never by its name or
// age. The state directory is read only when there is a correction to
// justify.
import { Array as Arr, Effect, Option, Result } from "effect"
import {
  type CandidateUnreadable,
  type CopyReading,
  HandoffUnreadable,
} from "../domain/account-justification.ts"
import type { HandoffApproved, ReportRecorded } from "../domain/events.ts"
import type { Finding, Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { Sha256 } from "../domain/session.ts"
import type { CorrectionNeed } from "../features/account-corrections.ts"
import type {
  Answerable,
  CopyRead,
  CorrectionRead,
  HeadedFinding,
} from "../features/account-known.ts"
import { findingsFileViolation } from "../features/findings-file-judged.ts"
import { copyReading } from "../format/findings-copy-sections.ts"
import { findingsFileParts } from "../format/findings-file.ts"
import { lenientUtf8 } from "../runtime/child-output.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import {
  type AccountStateFiles,
  copyWithDigest,
  type FoundCopies,
  type FoundCopy,
  foundCopies,
} from "./account-copies.ts"
import { reportedIn, type StateDirectory } from "./account-handoff.ts"
import { publishedHeadings } from "./findings-file.ts"

/** What was read for the corrections, and the candidates that failed. */
export interface CorrectionReads {
  readonly reads: ReadonlyArray<CorrectionRead>
  readonly problems: ReadonlyArray<CandidateUnreadable>
}

/** The findings a correction could answer, or its handoff unreadable. */
type AnswerableRead = Result.Result<Answerable, HandoffUnreadable>

/**
 * The reads for `needs` through `files`, the state directory `stateDir`
 * listed once when there is any (see the module comment).
 */
export const correctionReads = (
  files: AccountStateFiles,
  stateDir: string,
  needs: ReadonlyArray<CorrectionNeed>,
): Effect.Effect<CorrectionReads> =>
  Arr.isReadonlyArrayEmpty(needs)
    ? Effect.succeed({ reads: Arr.empty(), problems: Arr.empty() })
    : Effect.flatMap(
        foundCopies(files, stateDir),
        readsWith({ files, stateDir }, needs),
      )

/** Each need's read, with the candidates `found` and its problems. */
const readsWith =
  (state: StateDirectory, needs: ReadonlyArray<CorrectionNeed>) =>
  (found: FoundCopies): Effect.Effect<CorrectionReads> =>
    Effect.map(
      Effect.forEach(needs, correctionRead(state, found)),
      (reads) => ({ reads, problems: found.problems }),
    )

/**
 * One correction's read: its answerable findings, and its copy, looked
 * for by the approved digest whether or not the findings were read, so a
 * missing copy shows beside an unreadable handoff (gate mxnuzell-xkvex0
 * F3); the copy is judged by the contract only against findings read.
 */
const correctionRead =
  (state: StateDirectory, found: FoundCopies) =>
  (need: CorrectionNeed): Effect.Effect<CorrectionRead> =>
    Effect.map(answerableOf(state, need), (answerable) => ({
      need,
      answerable,
      copy: copyFor(found, need, Option.flatMap(answerable, Result.getSuccess)),
    }))

/**
 * The findings correction `need` could answer: none without an approval;
 * its review's recorded ones; else its stopped review's reported ones.
 */
const answerableOf = (
  state: StateDirectory,
  need: CorrectionNeed,
): Effect.Effect<Option.Option<AnswerableRead>> =>
  Effect.transposeOption(Option.map(need.approval, findingsFor(state, need)))

/** The findings of the review `approval` hands on from. */
const findingsFor =
  (state: StateDirectory, need: CorrectionNeed) =>
  (approval: HandoffApproved): Effect.Effect<AnswerableRead> =>
    Option.match(need.recorded, {
      onSome: (recorded) =>
        Effect.map(headed(approval.fromOpId, recorded), Result.succeed),
      onNone: () => stoppedFindings(state, approval.fromOpId, need.report),
    })

/** `findings` of review `reviewOpId`, each with the draft's heading. */
const headed = (
  reviewOpId: OpId,
  findings: Findings,
): Effect.Effect<Answerable> =>
  Effect.map(
    publishedHeadings({ reviewOpId, answerable: findings }),
    (headings) => ({
      reviewOpId,
      findings: Arr.zipWith(findings, headings, headedFinding),
    }),
  )

/** A finding and its heading. */
const headedFinding = (finding: Finding, heading: string): HeadedFinding => ({
  finding,
  heading,
})

/**
 * The findings stopped review `reviewOpId` reported in its handoff, read
 * at its recorded digest, or why the handoff is unreadable (ruling 2).
 */
const stoppedFindings = (
  state: StateDirectory,
  reviewOpId: OpId,
  report: Option.Option<ReportRecorded>,
): Effect.Effect<AnswerableRead> =>
  Effect.flatMap(reportedIn(state, report), (reported) =>
    Result.match(reported, {
      onFailure: (detail): Effect.Effect<AnswerableRead> =>
        Effect.succeed(Result.fail(unreadableHandoff(reviewOpId, detail))),
      onSuccess: (findings): Effect.Effect<AnswerableRead> =>
        Effect.map(headed(reviewOpId, findings), Result.succeed),
    }),
  )

/**
 * Review `reviewOpId`'s handoff unreadable for `detail`; Features notes
 * beside it whether the approved copy is missing.
 */
const unreadableHandoff = (reviewOpId: OpId, detail: string) =>
  new HandoffUnreadable({ reviewOpId, detail, copyMissing: Option.none() })

/**
 * The copy `need` was approved with, read, when a candidate holds it;
 * judged by the contract only against `answerable`, when read.
 */
const copyFor = (
  found: FoundCopies,
  need: CorrectionNeed,
  answerable: Option.Option<Answerable>,
): Option.Option<CopyRead> =>
  Option.map(
    Option.flatMap(Option.flatMap(need.approval, digestOf), copyIn(found)),
    copyReadOf(answerable),
  )

/** An approval's findings digest. */
const digestOf = (approval: HandoffApproved): Option.Option<Sha256> =>
  approval.findingsSha256

/** The candidate holding the bytes of `digest`. */
const copyIn =
  (found: FoundCopies) =>
  (digest: string): Option.Option<FoundCopy> =>
    copyWithDigest(found, digest)

/**
 * A copy read: by the contract when it is UTF-8 and keeps it against the
 * headings of `answerable`'s findings; free-form otherwise, and with no
 * reading at all when the findings were not read.
 */
const copyReadOf =
  (answerable: Option.Option<Answerable>) =>
  (copy: FoundCopy): CopyRead =>
    Option.match(strictUtf8(copy.bytes), {
      onNone: () => ({
        path: copy.path,
        text: lenientUtf8(copy.bytes),
        reading: Option.none(),
      }),
      onSome: (text) => ({
        path: copy.path,
        text,
        reading: Option.flatMap(answerable, (read) =>
          contractReading(text, read),
        ),
      }),
    })

/** The copy's reading when `text` keeps the contract; none otherwise. */
const contractReading = (
  text: string,
  answerable: Answerable,
): Option.Option<CopyReading> =>
  Option.isNone(violationOf(text, answerable))
    ? Option.some(copyReading(text))
    : Option.none()

/**
 * The first place `text` breaks the findings file contract, judged against
 * the headings of `answerable`'s findings, as `correct` judges it.
 */
const violationOf = (text: string, answerable: Answerable) =>
  findingsFileViolation(
    findingsFileParts(text),
    Arr.map(answerable.findings, headingOf),
  )

/** A headed finding's heading. */
const headingOf = (headed: HeadedFinding): string => headed.heading
