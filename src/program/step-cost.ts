// A step's or task review's cost record (dogfood-20 owner rulings 3 and 4):
// the published raw file read back through the state files' own read, never
// the stream as shown and never the `.streaming` file, decoded by Format and
// derived by Features. A failed read records `CostRawUnreadable` and never
// fails the step: the cost is evidence, and the step's outcome does not
// depend on it.
import { Effect, Match, Result } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
import { verifiedReviewProfile } from "../domain/profiles.ts"
import {
  CostRawUnreadable,
  type ReportedCost,
  StepCostRecorded,
} from "../domain/step-cost.ts"
import { claudeReported, codexReported } from "../features/step-cost.ts"
import { claudeCostLines } from "../format/claude-cost.ts"
import { codexCostTurns } from "../format/codex-cost.ts"
import type { StateFiles } from "../runtime/state-files.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"

/** Which op's cost, by which client, from which published raw file. */
export interface CostSource {
  readonly opId: OpId
  readonly client: Client
  readonly rawPath: string
}

/**
 * The cost record of `source.opId`: the published raw file at
 * `source.rawPath` read whole and decoded as `source.client`'s stream, or
 * {@link domain/step-cost!CostRawUnreadable} with the read's reason when it
 * cannot be read. Never fails.
 */
export const recordedCost = (
  stateFiles: Pick<StateFiles, "read">,
  source: CostSource,
): Effect.Effect<StepCostRecorded> =>
  Effect.map(
    Effect.result(stateFiles.read(source.rawPath)),
    (read) =>
      new StepCostRecorded({
        opId: source.opId,
        client: source.client,
        reported: Result.match(read, {
          onSuccess: reportedBy(source.client),
          onFailure: unreadable,
        }),
      }),
  )

/** The cost `client`'s raw file `bytes` report. */
const reportedBy =
  (client: Client) =>
  (bytes: Uint8Array): ReportedCost =>
    Match.value(client).pipe(
      Match.when(Clients.Claude, () =>
        claudeReported(claudeCostLines(strictUtf8)(bytes)),
      ),
      Match.when(Clients.Codex, () =>
        codexReported(
          verifiedReviewProfile.model,
          codexCostTurns(strictUtf8)(bytes),
        ),
      ),
      Match.exhaustive,
    )

/** The record of a raw file that could not be read. */
const unreadable = (failed: StateFileFailed): ReportedCost =>
  new CostRawUnreadable({ reason: failed.reason })
