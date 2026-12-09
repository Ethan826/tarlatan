// Steps 5 and 6 of a task review: the temporary directory, the intent and
// the launcher record, then Codex started on the brief with its start
// failure redacted, and the launch recorded before the run is followed to
// its end.
import { Array as Arr, Effect } from "effect"
import { Clients } from "../domain/clients.ts"
import {
  TaskReviewIntended,
  TaskReviewLaunched,
  type LogPosition,
} from "../domain/events.ts"
import { codexReviewArgv } from "../domain/profiles.ts"
import { ClientStartFailed } from "../domain/process.ts"
import { reviewerEnvironment } from "../features/client-environment.ts"
import { withoutBrief } from "../features/task-review-log.ts"
import { type ClientWatch, clientWatch } from "./client-watch.ts"
import { codexHomePaths } from "./codex-home.ts"
import type { AdmittedLaunch } from "./launch-prepared.ts"
import { launcherRecord } from "./launcher-record.ts"
import {
  admittedReviewScratch,
  type PreparedReviewScratch,
} from "./review-scratch.ts"
import type { TaskReviewFiles } from "./task-review-files.ts"
import { recordedTaskReview } from "./task-review-record.ts"
import type { TaskReviewContext } from "./task-review-context.ts"
import type { publishedReview } from "./task-review-stage.ts"

/** What steps 6 to 8 run with. */
export interface LaunchInput {
  readonly intended: TaskReviewIntended
  readonly files: TaskReviewFiles
  readonly position: LogPosition
  readonly brief: string
  readonly worktree: string
  /** The temporary directory's variables and the profile's arguments. */
  readonly admitted: AdmittedLaunch
}

/** What step 5 runs with: the published review and its scratch. */
export interface IntentInput {
  readonly ready: Effect.Success<ReturnType<typeof publishedReview>>
  readonly scratch: PreparedReviewScratch
  /** The log position the review read. */
  readonly position: LogPosition
  readonly worktree: string
}

/**
 * The prefix of a task review's stand-in, `task-review.profile-check`,
 * and of its temporary directory, `task-review.<opId>.<unique>`
 * (dogfood-33 ruling 2).
 */
export const taskReviewScratchPrefix = "task-review."

/**
 * Step 5 and on: the temporary directory named from the intended op id,
 * its release read by the launch's watch (launch-scratch.ts), so a
 * failed creation appends nothing and a failed append removes it; then
 * the launcher record, `TaskReviewIntended` with it in one append, the
 * announcement, and the launch.
 */
export const intendedAndLaunched = (
  context: TaskReviewContext,
  input: IntentInput,
) =>
  Effect.gen(function* () {
    const { capabilities } = context
    const { intended } = input.ready
    const watch = yield* clientWatch
    const admitted = yield* admittedReviewScratch(
      context,
      input.scratch,
      watch,
      `${taskReviewScratchPrefix}${intended.opId}.`,
    )
    const launcher = yield* launcherRecord(capabilities, intended.opId)
    const position = yield* capabilities.log.append(input.position, [
      intended,
      launcher,
    ])
    yield* capabilities.announce(intended.opId)
    return yield* launched(watchedContext(context, watch), {
      intended,
      files: input.ready.files,
      position,
      brief: input.ready.brief,
      worktree: input.worktree,
      admitted,
    })
  })

/**
 * Step 6's launch: the two staging files made empty at mode 0600 first,
 * then Codex in the worktree with the review profile and the reviewer's
 * environment, then `TaskReviewLaunched`, then the run to its end and
 * steps 6 to 8 after it (task-review-record.ts). The raw output streams
 * into its staging file by appending, and Codex writes its final message
 * over the existing one, so each keeps the mode 0600 it was made with and
 * no other local user can read the output, which may quote the task
 * (correction 3, finding F4).
 */
export const launched = (context: TaskReviewContext, input: LaunchInput) =>
  Effect.gen(function* () {
    const { capabilities } = context
    yield* Effect.forEach(
      [input.files.streaming, input.files.lastMessageStaging],
      (path) => capabilities.stateFiles.publishPrivate(path, new Uint8Array()),
      { discard: true },
    )
    const running = yield* clientStarted(context, input)
    const launch = new TaskReviewLaunched({
      opId: input.files.opId,
      pgid: running.pgid,
      leaderStartedAt: running.leaderStartedAt,
    })
    const position = yield* capabilities.log.append(input.position, [launch])
    return yield* recordedTaskReview(context, {
      running,
      files: input.files,
      position,
      taskPath: input.intended.taskPath,
    })
  })

/** `context` with its client starter kept by `watch` (client-watch.ts). */
const watchedContext = (
  context: TaskReviewContext,
  watch: ClientWatch,
): TaskReviewContext => ({
  ...context,
  capabilities: {
    ...context.capabilities,
    startClient: watch.watched(context.capabilities.startClient),
  },
})

/**
 * Codex started in the worktree with the review profile, running the
 * configured model (dogfood-31 ruling 4), and the reviewer's environment
 * with the temporary directory's variables over it (dogfood-33 ruling 3),
 * its raw output streaming into the staging file; a start failure has the
 * brief redacted ({@link briefRedacted}).
 */
const clientStarted = (context: TaskReviewContext, input: LaunchInput) => {
  const { capabilities, settings } = context
  const started = capabilities.startClient({
    argv: codexReviewArgv({
      brief: input.brief,
      lastMessageFile: input.files.lastMessageStaging,
      model: settings.models[Clients.Codex],
      permissions: input.admitted.permissions,
    }),
    cwd: input.worktree,
    env: {
      ...reviewerEnvironment(
        capabilities.parentEnvironment,
        codexHomePaths(settings.stateDir),
      ),
      ...input.admitted.environment,
    },
    rawPath: input.files.streaming,
  })
  return Effect.mapError(started, (failed) => briefRedacted(failed, input))
}

/**
 * A start failure with the brief redacted from its argv and its reason
 * (owner ruling R4, F2): the CLI prints every field of a failure, and the
 * brief holds the task's text, so each element and the reason name the
 * brief's published copy in its place (`withoutBrief`). The program, the
 * other arguments and the reason's diagnostic are kept.
 */
const briefRedacted = (failed: ClientStartFailed, input: LaunchInput) => {
  const redacted = (text: string) =>
    withoutBrief(text, input.brief, input.files.brief)
  return new ClientStartFailed({
    argv: Arr.map(failed.argv, redacted),
    reason: redacted(failed.reason),
  })
}
