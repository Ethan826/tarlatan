// A step's or task review's cost record (dogfood-20 owner rulings 3 and 4):
// the published raw file read back through the state files' own read, never
// the stream as shown and never the `.streaming` file, decoded by Format and
// derived by Features. A failed read records `CostRawUnreadable` and never
// fails the step: the cost is evidence, and the step's outcome does not
// depend on it.
import { Effect, Match, Result } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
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
  /**
   * The model the launch passed to Codex's `-m`, the configured one, which
   * a Codex cost records (dogfood-31 ruling 7); a Claude cost reads its
   * models from the stream and ignores it.
   */
  readonly codexModel: string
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
          onSuccess: reportedBy(source),
          onFailure: unreadable,
        }),
      }),
  )

/**
 * The cost `source.client`'s raw file `bytes` report; a Codex cost names
 * `source.codexModel`, the model the launch passed to `-m`.
 */
const reportedBy =
  (source: CostSource) =>
  (bytes: Uint8Array): ReportedCost =>
    Match.value(source.client).pipe(
      Match.when(Clients.Claude, () =>
        claudeReported(claudeCostLines(strictUtf8)(bytes)),
      ),
      Match.when(Clients.Codex, () =>
        codexReported(source.codexModel, codexCostTurns(strictUtf8)(bytes)),
      ),
      Match.exhaustive,
    )

/** The record of a raw file that could not be read. */
const unreadable = (failed: StateFileFailed): ReportedCost =>
  new CostRawUnreadable({ reason: failed.reason })
