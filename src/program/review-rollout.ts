// A review's rollout record (dogfood-9 owner ruling 8): once Codex
// exited, and before batch F whatever its final message's encoding,
// tarlatan finds the rollout of the one thread the review's stream
// started by walking the whole `codex/sessions` tree of the reviewer's
// home (its date directories are in local time), publishes a copy beside
// the attempt's other files and records `ReviewRolloutRecorded` with the
// copy's digest. The copy is published at mode 0600 (review
// D9-REVIEW-11), so a state directory at 0755 does not show other local
// users the transcript the 0700 home protects. No thread, more than one, no matching file, more than
// one, or a walk, read or publish that failed is recorded as
// `ReviewRolloutMissing` with the reason; the command does not fail and
// the review's outcome does not change. Only the reviewer's own home is
// searched, so a rollout in the owner's `~/.codex` is never taken.
import { Array as Arr, Effect, Result } from "effect"
import { type ProjectEvent, ReviewRolloutMissing, ReviewRolloutRecorded } from "../domain/events.ts"
import { singleRollout, singleThread } from "../features/review-rollout.ts"
import { codexThreadStarts } from "../format/codex.ts"
import type { FilesUnwalked } from "../runtime/file-walk.ts"
import type { StateFileFailed } from "../runtime/state-files.ts"
import type { ExitInput } from "./attempt.ts"
import { codexHomePaths } from "./codex-home.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * Batch F's rollout event for the review `input` describes: recorded, or
 * missing with the reason. Never fails.
 */
export const rolloutEvents = (context: SessionContext, input: ExitInput): Effect.Effect<ReadonlyArray<ProjectEvent>> =>
  Effect.map(Effect.result(recordedRollout(context, input)), (found) => [
    Result.getOrElse(found, (reason) => missing(input, reason)),
  ])

/** The rollout found, copied and recorded, or the reason it was not. */
const recordedRollout = (context: SessionContext, input: ExitInput) =>
  Effect.gen(function* () {
    const { stateFiles, walkFiles } = context.capabilities
    const threadId = yield* Effect.fromResult(singleThread(codexThreadStarts(Arr.getSuccesses(input.lines))))
    const sessions = codexHomePaths(context.settings.stateDir).sessions
    const found = yield* Effect.mapError(walkFiles(sessions), unwalkedReason)
    const sourcePath = yield* Effect.fromResult(singleRollout(found, threadId))
    const bytes = yield* Effect.mapError(stateFiles.read(sourcePath), fileReason("read"))
    const rolloutSha256 = yield* Effect.mapError(stateFiles.publishPrivate(input.files.rollout, bytes), fileReason("published"))
    return new ReviewRolloutRecorded({
      sessionId: input.session.opened.sessionId,
      opId: input.opId,
      threadId,
      sourcePath,
      rolloutPath: input.files.rollout,
      rolloutSha256,
    })
  })

/** The record of a rollout not recorded, for `reason`. */
const missing = (input: ExitInput, reason: string) =>
  new ReviewRolloutMissing({ sessionId: input.session.opened.sessionId, opId: input.opId, reason })

/** Why the sessions tree could not be walked. */
const unwalkedReason = (failed: FilesUnwalked): string =>
  `the sessions directory ${failed.root} could not be walked: ${failed.reason}`

/** Why a rollout file could not be read or its copy published. */
const fileReason =
  (verb: string) =>
  (failed: StateFileFailed): string =>
    `${failed.path} could not be ${verb}: ${failed.reason}`
