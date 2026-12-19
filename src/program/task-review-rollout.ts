import { Effect, Match, Result } from "effect"
import { Clients } from "../domain/clients.ts"
import { RolloutMissing, RolloutRecorded } from "../domain/events.ts"
import { type FoundRollout, foundRollout } from "./review-rollout.ts"
import type { TaskReviewFiles } from "./task-review-files.ts"
import type {
  RecordInput,
  TaskReviewRecordContext,
} from "./task-review-record.ts"

/** The rollout found and copied, or the reason it is not recorded. */
export const rolloutRecord = (
  context: TaskReviewRecordContext,
  lines: Parameters<typeof foundRollout>[1],
  input: RecordInput,
) =>
  Match.value(input.client).pipe(
    Match.when(Clients.Claude, () =>
      Effect.succeed(rolloutMissing("Claude keeps no rollout")),
    ),
    Match.when(Clients.Codex, () => codexRollout(context, lines, input.files)),
    Match.exhaustive,
  )

/** Captures the Codex rollout, or records why it could not be found. */
const codexRollout = (
  context: TaskReviewRecordContext,
  lines: Parameters<typeof foundRollout>[1],
  files: TaskReviewFiles,
) =>
  Effect.map(
    Effect.result(foundRollout(context, lines, files.rollout)),
    Result.match({
      onSuccess: rolloutRecorded(files),
      onFailure: rolloutMissing,
    }),
  )

/** The record of a rollout found and copied to the review's rollout file. */
const rolloutRecorded = (files: TaskReviewFiles) => (found: FoundRollout) =>
  new RolloutRecorded({
    threadId: found.threadId,
    sourcePath: found.sourcePath,
    rolloutPath: files.rollout,
    rolloutSha256: found.rolloutSha256,
  })

/** The record of a rollout not recorded, for `reason`. */
const rolloutMissing = (reason: string) => new RolloutMissing({ reason })
