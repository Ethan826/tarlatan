// A temporary directory of its own for one dogfood-38 test, removed
// afterwards however the test ends. Its real path is given, so a path
// under it compares equal to one the code resolved.
import { Effect } from "effect"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"

/** Runs `use` over a fresh directory and removes it afterwards. */
export const withScratch = <A, E, R>(
  use: (dir: string) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-d38-`))),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )
