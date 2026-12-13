// The owner's findings file for `correct`: its published copy, named by
// its own hash, and the text and digest the correction records, once the
// file is read, decoded and judged against the findings file contract
// (dogfood-40a; Format splits it, Features judges it).
import { Effect, Option } from "effect"
import { FindingsFileMalformed } from "../domain/findings-file.ts"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { Sha256 } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { findingsFileViolation } from "../features/findings-file-judged.ts"
import { findingsFileParts } from "../format/findings-file.ts"
import { findingHeading } from "../format/findings.ts"
import { lenientUtf8 } from "../runtime/child-output.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { strictText, utf8Bytes } from "./client-output.ts"
import type { SessionContext } from "./session-context.ts"
import { FindingsFileUnreadable } from "./session-errors.ts"

/**
 * What `correct` refuses the owner's findings file for: a file missing or
 * not UTF-8, or one that breaks the contract (dogfood-40a ruling 2).
 */
export type FindingsFileRefusal = FindingsFileUnreadable | FindingsFileMalformed

/**
 * The review a correction answers: its op id, and the findings the
 * correction may answer (Features' `answerableFindings`).
 */
export interface CorrectedReview {
  readonly reviewOpId: OpId
  readonly answerable: Findings
}

/**
 * Why a findings file whose bytes are not UTF-8 is unreadable (review finding
 * R04).
 */
const findingsNotUtf8 = "not valid UTF-8"

/** Why a findings file that is not there is unreadable. */
const findingsMissing = "no file at this path"

/**
 * The path of the published copy of findings whose bytes hash to `sha256`:
 * `<sessionId>.<reviewOpId>.<sha256>.findings.md`. Named by its own hash,
 * each distinct findings file given for a review keeps its own copy, so a
 * correction retried with other findings (dogfood-8b) never replaces the
 * bytes an earlier `HandoffApproved` recorded (task review finding F3).
 */
export const findingsCopyPath = (
  stateDir: string,
  sessionId: string,
  reviewOpId: string,
  sha256: string,
) => `${stateDir}/${sessionId}.${reviewOpId}.${sha256}.findings.md`

/**
 * The owner's findings file, read and decoded: its text, its SHA-256, and
 * the publication of its copy at {@link findingsCopyPath}, which the
 * caller runs once the brief is known to fit, so a refused correction
 * publishes nothing (dogfood-26 ruling 9). A missing file or bytes that
 * are not UTF-8 are `FindingsFileUnreadable`, a refusal; a read that fails
 * for any other reason keeps its own `StateFileFailed`, a failure (review
 * item R01). A file that reads but breaks the findings file contract,
 * judged against the headings the draft renders for `answerable` of
 * review `reviewOpId`, is `FindingsFileMalformed`, a refusal too, at its
 * first violation (dogfood-40a rulings 1 and 2). The text is kept as
 * given: the brief shows it, and the copy holds the bytes read (ruling 3).
 */
export const ownerFindings = (
  context: SessionContext,
  session: OpenSession,
  review: CorrectedReview,
  path: string,
) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
    const read = yield* stateFiles.readIfPresent(path)
    const bytes = yield* Effect.fromOption(
      read,
      () => new FindingsFileUnreadable({ path, reason: findingsMissing }),
    )
    const sha256 = Sha256.make(sha256Of(bytes))
    const copy = findingsCopyPath(
      context.settings.stateDir,
      session.opened.sessionId,
      review.reviewOpId,
      sha256,
    )
    const text = yield* Effect.mapError(
      strictText(path, bytes),
      () => new FindingsFileUnreadable({ path, reason: findingsNotUtf8 }),
    )
    yield* judgedContract(path, text, review)
    return { text, sha256, publish: stateFiles.publish(copy, bytes) }
  })

/**
 * Fails with `FindingsFileMalformed` at the first violation of the
 * contract in `text`, the file at `path`; succeeds when there is none.
 */
const judgedContract = (
  path: string,
  text: string,
  review: CorrectedReview,
): Effect.Effect<void, FindingsFileMalformed> =>
  Effect.flatMap(publishedHeadings(review), (headings) =>
    Option.match(findingsFileViolation(findingsFileParts(text), headings), {
      onNone: () => Effect.void,
      onSome: (violation) =>
        Effect.fail(new FindingsFileMalformed({ path, ...violation })),
    }),
  )

/**
 * The heading lines the draft renders for the findings `review` may
 * answer, each as the draft publishes it: encoded as UTF-8, as
 * `utf8Bytes` writes the draft, and read back. A lone surrogate in an id
 * or a severity is then U+FFFD, as in the draft on disk, so the unedited
 * draft matches its own finding, and a finding whose heading holds U+FFFD
 * there renders the same line, which heads neither (owner ruling R6 F3).
 */
export const publishedHeadings = (review: CorrectedReview) =>
  Effect.forEach(review.answerable, (finding) =>
    Effect.map(
      utf8Bytes(findingHeading(review.reviewOpId)(finding)),
      lenientUtf8,
    ),
  )
