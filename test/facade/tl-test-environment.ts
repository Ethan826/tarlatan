// The environment of the `tl-test` harness: the bound on a run, the signal that
// kills one, the path of `tl-test`'s entry, the Node binary and the base
// environment its runs use. Split from tl-test-harness.ts.
import { spawnSync } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"

/** The bound on one `tl-test` run in these tests, in milliseconds. */
export const runBoundMillis = 60_000

/** The signal that ends a `tl-test` past its bound: one no process can handle
 * (F6 of correction 2). */
export const hardKill = "SIGKILL"

/** `tl-test`'s entry, by its real path. */
export const tlTestScript = realpathSync(
  `${import.meta.dirname}/../../src/facade/tl-test.ts`,
)

/** What `node -p` prints for a candidate: Node's version, or "bun" for Bun's
 * stand-in. */
const runtimeOf = (path: string): string => {
  const result = spawnSync(
    path,
    ["-p", "typeof Bun === 'undefined' ? process.versions.node : 'bun'"],
    {
      encoding: "utf8",
    },
  )
  return result.status === 0 ? result.stdout.trim() : "bun"
}

const candidates = (process.env.PATH ?? "")
  .split(":")
  .filter((directory) => directory !== "")
  .map((directory) => `${directory}/node`)
  .filter((path) => existsSync(path))
  .map((path) => ({ path, version: runtimeOf(path) }))

const found = candidates.find((candidate) => candidate.version !== "bun")

/** The first Node on PATH that is not Bun: its absolute path and major version
 * (0 when none). */
export const node = {
  path: found?.path ?? "",
  major: Number((found?.version ?? "0").split(".")[0]),
}

/** The environment `tl-test` runs with in these tests: PATH and HOME, and
 * nothing of Node's or Bun's. */
export const baseEnv: Readonly<Record<string, string>> = {
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
}
