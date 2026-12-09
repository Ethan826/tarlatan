// Test helper (dogfood-33 ruling 1): the review scratch calls over the
// disk, and a wrapper that counts the scratch preparations and the
// allocations a launch asks for, for the tests that show a refusal makes
// nothing, or that Claude's review never reaches them.
import { Effect } from "effect"
import { existsSync } from "node:fs"
import type { ReviewScratchCalls } from "../../src/program/review-scratch.ts"
import { preparedScratchRoot } from "../../src/program/test-scratch.ts"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"
import { makeTemporaryDirectory } from "../../src/runtime/test-launch-files.ts"

/** The disk's review scratch calls, written out as production's default. */
export const diskReviewScratchFiles: ReviewScratchCalls = {
  prepareRoot: preparedScratchRoot,
  make: makeTemporaryDirectory,
  identityOf: diskIdentity,
}

/** A directory an allocation made, and whether it existed once made. */
export interface Allocated {
  readonly path: string
  readonly existed: boolean
}

/**
 * `calls`, counting each preparation and each allocation asked for, and
 * recording each directory an allocation made with whether it was on the
 * disk once made (review W1: a case that expects the directory gone also
 * shows it was made).
 */
export const countingFiles = (calls: ReviewScratchCalls) => {
  const prepared: Array<unknown> = []
  const made: Array<string> = []
  const allocated: Array<Allocated> = []
  const counted: ReviewScratchCalls = {
    prepareRoot: (root) =>
      Effect.andThen(
        Effect.sync(() => prepared.push(root)),
        calls.prepareRoot(root),
      ),
    make: (root, prefix) =>
      Effect.andThen(
        Effect.sync(() => made.push(`${root}/${prefix}`)),
        Effect.tap(calls.make(root, prefix), (directory) =>
          Effect.sync(() =>
            allocated.push({
              path: directory.path,
              existed: existsSync(directory.path),
            }),
          ),
        ),
      ),
    identityOf: calls.identityOf,
  }
  return { files: counted, prepared, made, allocated }
}
