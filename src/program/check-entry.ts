// One entry of a check, run and recorded (shared session record design,
// section 4; dogfood-26 rulings 4 to 6): its output file opened in the
// check's directory, its holder's start appended as `CheckCommandStarted`
// once it has spawned and before its command is sent to it
// (check-entry-start.ts), the run followed by the injected follower, which
// reads nothing without `--follow`, its ending from the holder's result,
// its output published as a state file byte for byte with its SHA-256, and
// its
// `CheckCommandRecorded` (check-entry-record.ts). An entry that could not
// start has no output file and lasts 0 ms; so does a skipped one.
import { Effect, Option, Result } from "effect"
import { NotStarted } from "../domain/check-endings.ts"
import type { CheckCommandRecorded } from "../domain/check-events.ts"
import type { EndedRun } from "../domain/test-holder.ts"
import type { TestDidNotStart } from "../domain/test-runs.ts"
import { endingOfRun } from "../features/check-outcome.ts"
import type { PlannedEntry } from "../features/check-plan.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { monotonicMillis } from "../runtime/test-events.ts"
import type { CheckAppend } from "./check-append.ts"
import type { CheckContext } from "./check-context.ts"
import {
  durationOf,
  type EntryPlace,
  outputPathOf,
  publishedPathOf,
  recordedWith,
} from "./check-entry-record.ts"
import { holderStarted } from "./check-entry-start.ts"

/** An entry's record, and the publication of its output if it failed. */
export interface EntryResult {
  readonly recorded: CheckCommandRecorded
  readonly unpublished: Option.Option<StateFileFailed>
}

/**
 * Runs `entry` (see the module comment) and appends its record. Fails as
 * the log fails; a failed publication is in the result, not a failure.
 */
export const ranEntry = (
  context: CheckContext,
  append: CheckAppend,
  place: EntryPlace,
  entry: PlannedEntry,
) =>
  Effect.gen(function* () {
    const { checkFiles } = context.capabilities
    const output = outputPathOf(place, entry)
    const opened = yield* Effect.result(checkFiles.openOutput(output))
    const result = yield* Result.match(opened, {
      onFailure: (unstarted) =>
        Effect.succeed(unstartedEntry(place, entry, unstarted.reason)),
      onSuccess: (descriptor) =>
        Effect.ensuring(
          startedEntry(context, append, place, entry, descriptor),
          checkFiles.close(descriptor),
        ),
    })
    yield* append([result.recorded])
    return result
  })

/** An entry whose output file or holder could not start. */
const unstartedEntry = (
  place: EntryPlace,
  entry: PlannedEntry,
  reason: string,
): EntryResult => {
  const ending = new NotStarted({ reason })
  return {
    recorded: recordedWith(place, entry, ending, 0, Option.none()),
    unpublished: Option.none(),
  }
}

/**
 * An entry whose output is open at `descriptor`: run, followed, timed,
 * and its output published when the command started.
 */
const startedEntry = (
  context: CheckContext,
  append: CheckAppend,
  place: EntryPlace,
  entry: PlannedEntry,
  descriptor: number,
) =>
  Effect.gen(function* () {
    const finish = yield* context.capabilities.followEntry(descriptor)
    const timed = yield* timedRun(context, place, entry, descriptor, append)
    yield* finish
    return yield* Result.match(timed.run, {
      onFailure: (unstarted) =>
        Effect.succeed(unstartedEntry(place, entry, unstarted.reason)),
      onSuccess: (ended) => publishedEntry(context, place, entry, ended, timed),
    })
  })

/**
 * The run under the holder, with its monotonic duration in ms. A command
 * that did not start is in the result; a failed append of its start fails
 * the run.
 */
const timedRun = (
  context: CheckContext,
  place: EntryPlace,
  entry: PlannedEntry,
  descriptor: number,
  append: CheckAppend,
) =>
  Effect.gen(function* () {
    const startedAt = yield* monotonicMillis
    const run = yield* Effect.catchTag(
      Effect.map(
        context.capabilities.runEntry(
          {
            argv: entry.argv,
            cwd: place.treeDirectory,
            env: place.env,
            runDirectory: place.checkDirectory,
            outputDescriptor: descriptor,
            timeLimitSeconds: entry.timeoutSeconds,
          },
          holderStarted(context, place, entry, append),
        ),
        ranToEnd,
      ),
      "TestDidNotStart",
      unstartedRun,
    )
    const measured = (yield* monotonicMillis) - startedAt
    return { run, measured }
  })

/** A run that ended, as a result. */
const ranToEnd = (ended: EndedRun): Result.Result<EndedRun, TestDidNotStart> =>
  Result.succeed(ended)

/** A run whose command did not start, as a result. */
const unstartedRun = (
  unstarted: TestDidNotStart,
): Effect.Effect<Result.Result<EndedRun, TestDidNotStart>> =>
  Effect.succeed(Result.fail(unstarted))

/** A started entry's ending, its duration, and its published output. */
const publishedEntry = (
  context: CheckContext,
  place: EntryPlace,
  entry: PlannedEntry,
  ended: EndedRun,
  timed: { readonly measured: number },
) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
    const path = publishedPathOf(context.settings.stateDir, place, entry)
    const published = yield* Effect.result(
      Effect.flatMap(stateFiles.read(outputPathOf(place, entry)), (bytes) =>
        stateFiles.publish(path, bytes),
      ),
    )
    const output = Option.map(Result.getSuccess(published), (digest) => ({
      path,
      digest,
    }))
    const durationMs = durationOf(ended, timed.measured)
    const ending = endingOfRun(ended)
    return {
      recorded: recordedWith(place, entry, ending, durationMs, output),
      unpublished: Result.getFailure(published),
    }
  })
