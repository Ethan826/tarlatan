// Step 1 of a task review: a path made absolute and resolved, with the
// bytes of the regular file there read once through one descriptor.
import { Effect, Option } from "effect"
import {
  maxBriefBytes,
  NotARegularFile,
  TaskReviewBriefTooLarge,
} from "../domain/task-review.ts"
import {
  type InspectedPath,
  type InspectPath,
} from "../runtime/file-presence.ts"
import type {
  TaskReviewContext,
  TaskReviewOptions,
} from "./task-review-context.ts"

/**
 * A path as step 1 found it: absolute and resolved, with the bytes read through
 * its one descriptor.
 */
export interface RegularFile {
  readonly path: string
  readonly bytes: Uint8Array
}

/**
 * Step 1: the path made absolute and resolved, with the bytes of the
 * regular file there, read once (coordinator's ruling R1), as
 * `inspected` found them; `NotARegularFile` otherwise. Every later step
 * uses these bytes, so the path is never opened again.
 */
export const regularFile = <E>(inspected: Effect.Effect<InspectedPath, E>) =>
  Effect.flatMap(inspected, (found) =>
    Option.match(found.bytes, {
      onNone: () => Effect.fail(new NotARegularFile({ path: found.path })),
      onSome: (bytes): Effect.Effect<RegularFile> =>
        Effect.succeed({ path: found.path, bytes }),
    }),
  )

/**
 * Step 1 for a task's path: the resolved path and the bytes of the
 * regular file there, `NotARegularFile` otherwise, read with the cap
 * `maxBytes` when one is given. A task review passes {@link maxBriefBytes},
 * since every brief holds the whole task (the owner's ruling R6 on review
 * mx8eleha-9lq3ss, F1): a larger task file is refused with
 * `TaskReviewBriefTooLarge` on the size fstat reports, before any byte is
 * read, decoded or published. `task ruling add` and `session open` pass
 * none and read a task file of any size (dogfood-18 owner rulings 1 and
 * 4); include paths and `task status` read without a cap too.
 */
export const taskFileOf = (
  inspect: InspectPath,
  path: string,
  maxBytes: Option.Option<number>,
) =>
  regularFile(
    Effect.catchTag(
      inspect(path, Option.getOrUndefined(maxBytes)),
      "FileTooLarge",
      (tooLarge) =>
        Effect.fail(
          new TaskReviewBriefTooLarge({
            bytes: tooLarge.bytes,
            limit: tooLarge.limit,
          }),
        ),
    ),
  )

/**
 * Step 1 for a task review: the task's path read with the cap of one
 * argument's limit ({@link maxBriefBytes}), then each include's path, in
 * the owner's order.
 */
export const inspectedInputs = (
  context: TaskReviewContext,
  options: TaskReviewOptions,
) =>
  Effect.gen(function* () {
    const { inspectPath } = context.capabilities
    const task = yield* taskFileOf(
      inspectPath,
      options.taskFile,
      Option.some(maxBriefBytes),
    )
    const includes = yield* Effect.forEach(options.includes, (include) =>
      regularFile(inspectPath(include)),
    )
    return { task, includes }
  })
