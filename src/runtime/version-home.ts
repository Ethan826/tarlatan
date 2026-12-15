// The release probe's temporary git HOME (issue 9). Each probe starts
// with an empty directory and attempts to remove it when the probe ends.
import { Effect } from "effect"
import { mkdtempSync, rmdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { fileCall } from "./file-call.ts"

/** Runs the checkout probe with a fresh empty git HOME outside the checkout. */
export const withVersionHome = <A, E>(
  use: (home: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.flatMap(Effect.sync(tmpdir), makeHome),
    use,
    (home) => Effect.ignore(removeHome(home)),
  )

/** Both creation and release act on the directory this call created. */
const makeHome = (root: string) => {
  const prefix = `${root}/tarlatan-version-`
  return fileCall(prefix, () => mkdtempSync(prefix))
}

/** Removes only the empty directory acquired for the probe. */
const removeHome = (home: string) =>
  fileCall(home, () => {
    rmdirSync(home)
  })
