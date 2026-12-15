import { expect } from "@effect/vitest"
import { Effect } from "effect"
import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { git, makeRepo, repositoryMillis } from "../runtime/git-repo.ts"

const source = `${import.meta.dirname}/../..`

/** The package version of the disposable running checkout. */
export const version = "7.8.9"

/** Copies the real CLI modules with dependencies outside the index. */
export const copyEntry = (root: string): void => {
  mkdirSync(root, { recursive: true })
  cpSync(`${source}/src`, `${root}/src`, { recursive: true })
  symlinkSync(`${source}/node_modules`, `${root}/node_modules`)
  writeFileSync(`${root}/package.json`, JSON.stringify({ version }))
  writeFileSync(`${root}/.gitignore`, "node_modules\nignored\n")
  writeFileSync(`${root}/tracked`, "original\n")
}

/** Makes a checkout whose current commit contains the copied entry. */
export const makeCheckout = (dir: string) =>
  Effect.gen(function* () {
    const root = `${dir}/running`
    yield* makeRepo(dir, "running")
    copyEntry(root)
    yield* git(root, "add", ".")
    yield* git(root, "commit", "-m", "running entry")
    return root
  })

/** Runs the copied entry with a foreign cwd and a fixed client-free PATH. */
export const entry = (
  root: string,
  cwd: string,
  ...args: ReadonlyArray<string>
) =>
  spawnSync(process.execPath, [`${root}/src/facade/main.ts`, ...args], {
    cwd,
    env: { PATH: "/nonexistent-tarlatan-path" },
    encoding: "utf8",
    timeout: repositoryMillis,
    killSignal: "SIGKILL",
  })

/** A successful command prints one version line with no stderr. */
export const expectVersion = (
  run: ReturnType<typeof entry>,
  printed: string,
): void => {
  expect(run.status).toBe(0)
  expect(run.stderr).toBe("")
  expect(run.stdout).toBe(`${printed}\n`)
}

/** Git's full commit id is shortened only in the printed line. */
export const development = (commit: string) =>
  `${version}+dev.${commit.slice(0, 12)}`
