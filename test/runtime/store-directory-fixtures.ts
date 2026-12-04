// Shared steps of the store-directory tests: a described directory and a run
// inside a temporary one.
// Split from store-directory.test.ts; its full header is in
// store-directory.test.ts.
import { Effect, Match } from "effect"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import type { LayoutRefused } from "../../src/domain/layout.ts"
import {
  type StoreDirectoryParentMissing,
  type StoreDirectoryRefused,
} from "../../src/domain/store-directory.ts"

/** A refusal as its kind and fields, so a test compares every part of it. */
export const described = (
  failure: StoreDirectoryParentMissing | StoreDirectoryRefused | LayoutRefused,
): ReadonlyArray<string> =>
  Match.valueTags(failure, {
    StoreDirectoryRefused: (refused) => [
      "StoreDirectoryRefused",
      refused.directory,
      refused.reason,
    ],
    StoreDirectoryParentMissing: (missing) => [
      "StoreDirectoryParentMissing",
      missing.directory,
      missing.parent,
    ],
    LayoutRefused: (layout) => ["LayoutRefused", ...layout.reasons],
  })

/** Runs `use` in a fresh canonical temporary directory and removes it
 * afterwards. */
export const inTemporary = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-store-dir-`)),
    ),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )
