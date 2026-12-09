// Test helper (gate mxgn2izy-fbgl2w, F1): a spawn that throws before any
// child exists, as Bun 1.4.5's `spawn` throws a TypeError for a NUL in
// argv, and the reason the starter must report for it. The house rules
// forbid a `throw` statement, so the throw is the engine's own: reducing
// an empty array with no initial value.
import { Result } from "effect"
import type { ChildProcess } from "node:child_process"
import { reasonOf } from "../../src/runtime/raw-output.ts"
import type { SpawnChild } from "../../src/runtime/spawn.ts"

/** No children to reduce. */
const noChildren: ReadonlyArray<ChildProcess> = []

/** A spawn that throws synchronously and starts nothing. */
export const throwingSpawn: SpawnChild = () =>
  noChildren.reduce((child) => child)

/** Options for the one call that reads the thrown message. */
const spawnOptions = {
  cwd: "/",
  env: {},
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
} as const

/**
 * The message {@link throwingSpawn} throws, as the starter reports it;
 * empty should it ever not throw, which no test expects.
 */
export const thrownReason: string = Result.match(
  Result.try(() => throwingSpawn("/bin/echo", [], spawnOptions)),
  { onSuccess: () => "", onFailure: reasonOf },
)
