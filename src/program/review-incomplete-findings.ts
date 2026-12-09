// The stopgap for a stopped review's findings (owner ruling R3 of
// dogfood-33, refined by R5 and R8): when a review's final message carries
// the incomplete marker on its own line, outside fences and quotes, whatever
// unusable outcome it was recorded (`Unclassified`, `Crashed`,
// `RateLimited` or `MaxTurns`), and its findings block, read without the
// marker, decodes with at least one finding, those findings are written to
// their own file, in the findings draft's format (Format's
// `renderFindingsDraft`), at mode 0600:
// `<stateDir>/<sessionId>.<opId>.incomplete-findings.md` for a session
// review, `<stateDir>/task-review.<opId>.incomplete-findings.md` for a task
// review. The session's findings draft is never written, the recorded
// outcome is kept, and no event records the file. The notice
// (review-incomplete-notice.ts) and `status` name it.
import { Array as Arr, Effect, Option, Result } from "effect"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { decodeFindingsBlock, renderFindingsDraft } from "../format/findings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import { utf8Bytes } from "./client-output.ts"

/** Where a stopped review's findings are kept, and the review's op. */
export interface IncompleteFindingsFile {
  readonly path: string
  readonly opId: OpId
}

/** The state files' private publication, all the stopgap writes with. */
export type PrivatePublisher = Pick<StateFiles, "publishPrivate">

/**
 * The findings a stopped review's final message `handoff` reported: its
 * findings block decoded without regard to the marker, when it decodes
 * and holds at least one finding; none otherwise.
 */
export const reportedFindings = (handoff: string): Option.Option<Findings> =>
  Option.filter(
    Result.getSuccess(decodeFindingsBlock(handoff)),
    Arr.isReadonlyArrayNonEmpty,
  )

/**
 * Writes the findings `handoff` reported (see {@link reportedFindings})
 * to `file.path` with `file.opId`'s qualified ids, and gives the path;
 * writes nothing and gives none when it reported none. Fails as the
 * publication fails.
 */
export const keptIncompleteFindings = (
  stateFiles: PrivatePublisher,
  file: IncompleteFindingsFile,
  handoff: string,
): Effect.Effect<Option.Option<string>, StateFileFailed> =>
  Effect.transposeOption(
    Option.map(reportedFindings(handoff), publishedTo(stateFiles, file)),
  )

/** Publishes `findings` at `file.path`, at mode 0600, and gives the path. */
const publishedTo =
  (stateFiles: PrivatePublisher, file: IncompleteFindingsFile) =>
  (findings: Findings) =>
    Effect.as(
      Effect.flatMap(
        utf8Bytes(renderFindingsDraft(file.opId, findings)),
        (bytes) => stateFiles.publishPrivate(file.path, bytes),
      ),
      file.path,
    )
