// Shared steps of the test-path tests: a root, a FIFO, an inspected file, a
// model probe and a directory or regular file.
// Split from test-paths.test.ts; its full header is in test-paths.test.ts.
import { expect } from "@effect/vitest"
import { Effect, Option, Result } from "effect"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  inspectTestFile,
  type PathEntry,
  type PathProbe,
} from "../../src/runtime/test-paths.ts"

/** A fresh directory with a worktree and an outside directory, both real paths.
 * */
export const makeRoot = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tl-test-paths-`))
  mkdirSync(`${root}/worktree`)
  mkdirSync(`${root}/outside`)
  return { root, worktree: `${root}/worktree`, outside: `${root}/outside` }
}

/** Makes a FIFO at `path` with the system's mkfifo. */
export const makeFifo = (path: string) => {
  expect(spawnSync("mkfifo", [path], { encoding: "utf8" }).status).toBe(0)
}

/** The refusal's reason, or "accepted", from `check`. */
export const reasonOf = (
  check: Effect.Effect<void, { readonly reason: string }>,
) =>
  Effect.map(Effect.result(check), (result) =>
    Result.match(result, {
      onSuccess: () => "accepted",
      onFailure: (refused) => refused.reason,
    }),
  )

/** The refusal's reason, or "accepted", on the disk. */
export const inspected = (worktree: string, path: string) =>
  reasonOf(inspectTestFile(worktree, path))

/** A probe over a model: lstat finds `entries` by path, realpath maps a path
 * through `realPaths`. */
export const modelProbe = (
  entries: Readonly<Record<string, PathEntry>>,
  realPaths: Readonly<Record<string, string>>,
  calls: Array<string>,
): PathProbe => ({
  entryAt: (path) => {
    calls.push(path)
    return Option.fromNullishOr(entries[path])
  },
  realPath: (path) => Option.fromNullishOr(realPaths[path]),
})

export const directory: PathEntry = {
  link: false,
  directory: true,
  file: false,
}

export const regular: PathEntry = { link: false, directory: false, file: true }
