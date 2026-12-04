// A review's rollout record (dogfood-9 owner ruling 8): once Codex
// exited, and before batch F whatever its final message's encoding,
// tarlatan finds the rollout of the one thread the review's stream
// started by walking the whole `codex/sessions` tree of the reviewer's
// home (its date directories are in local time), publishes a copy beside
// the attempt's other files and records `ReviewRolloutRecorded` with the
// copy's digest. The copy is published at mode 0600 (review
// D9-REVIEW-11), so a state directory at 0755 does not show other local
// users the transcript the 0700 home protects. No thread, more than one, no
// matching file, more than one, or a walk, read or publish that failed is
// recorded as `ReviewRolloutMissing` with the reason; the command does not
// fail and the review's outcome does not change. Only the reviewer's own
// home is searched, so a rollout in the owner's `~/.codex` is never taken.
import { Array as Arr, Effect, Result } from "effect"
import {
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { ThreadId } from "../domain/ids.ts"
import type { StdoutLine } from "../domain/process.ts"
import type { Sha256 } from "../domain/session.ts"
import { singleRollout, singleThread } from "../features/review-rollout.ts"
import { codexThreadStarts } from "../format/codex.ts"
import type { FilesUnwalked } from "../runtime/file-walk.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { ExitInput } from "./launch-plan.ts"
import { codexHomePaths } from "./codex-home.ts"
import type {
  SessionCapabilities,
  SessionContext,
  SessionSettings,
} from "./session-context.ts"

/**
 * A rollout found and copied: its thread, the file it was found at, and the
 * SHA-256 of its published copy.
 */
export interface FoundRollout {
  readonly threadId: ThreadId
  readonly sourcePath: string
  readonly rolloutSha256: Sha256
}

/**
 * What finding a rollout reads and writes: the state files, the walk and the
 * state directory.
 */
export interface RolloutContext {
  readonly capabilities: Pick<SessionCapabilities, "stateFiles" | "walkFiles">
  readonly settings: Pick<SessionSettings, "stateDir">
}

/**
 * Batch F's rollout event for the review `input` describes: recorded, or
 * missing with the reason. Never fails.
 */
export const rolloutEvents = (
  context: SessionContext,
  input: ExitInput,
): Effect.Effect<ReadonlyArray<ProjectEvent>> =>
  Effect.map(
    Effect.result(foundRollout(context, input.lines, input.files.rollout)),
    (found) => [
      Result.match(found, {
        onSuccess: (rollout) => recorded(input, rollout),
        onFailure: (reason) => missing(input, reason),
      }),
    ],
  )

/**
 * The rollout of the one thread `lines` started (dogfood-9 owner ruling
 * 8): found by walking the reviewer's whole `codex/sessions` tree, read,
 * and published at mode 0600 as `rolloutPath`; or, as the failure, the
 * reason it was not, in free text: no thread or more than one, no
 * matching file or more than one, or a walk, read or publish that failed.
 * `review` and `task review` each build their own event from it
 * (dogfood-17 owner ruling 3).
 */
export const foundRollout = (
  context: RolloutContext,
  lines: ReadonlyArray<StdoutLine>,
  rolloutPath: string,
): Effect.Effect<FoundRollout, string> =>
  Effect.gen(function* () {
    const { stateFiles, walkFiles } = context.capabilities
    const threadId = yield* Effect.fromResult(
      singleThread(codexThreadStarts(Arr.getSuccesses(lines))),
    )
    const sessions = codexHomePaths(context.settings.stateDir).sessions
    const found = yield* Effect.mapError(walkFiles(sessions), unwalkedReason)
    const sourcePath = yield* Effect.fromResult(singleRollout(found, threadId))
    const bytes = yield* Effect.mapError(
      stateFiles.read(sourcePath),
      fileReason("read"),
    )
    const rolloutSha256 = yield* Effect.mapError(
      stateFiles.publishPrivate(rolloutPath, bytes),
      fileReason("published"),
    )
    return { threadId, sourcePath, rolloutSha256 }
  })

/** The record of review `input`'s rollout, found and copied. */
const recorded = (input: ExitInput, rollout: FoundRollout) =>
  new ReviewRolloutRecorded({
    sessionId: input.session.opened.sessionId,
    opId: input.opId,
    threadId: rollout.threadId,
    sourcePath: rollout.sourcePath,
    rolloutPath: input.files.rollout,
    rolloutSha256: rollout.rolloutSha256,
  })

/** The record of a rollout not recorded, for `reason`. */
const missing = (input: ExitInput, reason: string) =>
  new ReviewRolloutMissing({
    sessionId: input.session.opened.sessionId,
    opId: input.opId,
    reason,
  })

/** Why the sessions tree could not be walked. */
const unwalkedReason = (failed: FilesUnwalked): string =>
  `the sessions directory ${failed.root} could not be walked: ${failed.reason}`

/** Why a rollout file could not be read or its copy published. */
const fileReason =
  (verb: string) =>
  (failed: StateFileFailed): string =>
    `${failed.path} could not be ${verb}: ${failed.reason}`
