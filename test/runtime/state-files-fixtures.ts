// Shared steps of the state-file tests: a temporary directory and the bytes
// `abc` with their SHA-256.
// Split from state-files.test.ts; its full header is in state-files.test.ts.
import { Effect } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"

/** Runs `use` with a fresh temporary directory, removed afterwards. */
export const withTemporaryDirectory = <A, E>(
  use: (dir: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-state-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** "abc" and its SHA-256 (FIPS 180-2, appendix B.1). */
export const abc = Uint8Array.from([0x61, 0x62, 0x63])

export const abcSha256 =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
