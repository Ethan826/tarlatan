// Shared by the recursion audit tests (dogfood-49b2, test facts 3 and 4):
// the repository's paths, a canonical temporary directory removed after
// use, and a blocking run of `bun` with the test's environment less
// TARLATAN_RECURSION_APPROVALS, plus what the run adds.
import { spawnSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { Effect } from "effect"

// vitest runs from the repository root; no @types/node is installed.
declare const process: {
  cwd: () => string
  env: Readonly<Record<string, string | undefined>>
}

/** The repository root. */
export const repositoryRoot = process.cwd()

/** The vendored lint bundle. */
const lintBundle = `${repositoryRoot}/.claude/skills/effect-v4/lint`

/** The vendored audit (task ruling 3). */
export const auditScript = `${lintBundle}/recursion.audit.js`

/** The variable that names the approvals manifest (task ruling 3). */
export const approvalsVariable = "TARLATAN_RECURSION_APPROVALS"

/** The manifest the lint README requires of a project with no approvals. */
export const emptyManifest = '{"schemaVersion":1,"boundedRecursions":[]}'

/** A run's longest wait: the full audit lints every file in src/ twice. */
export const runTimeout = 600_000

/** Bytes per output stream, allowing the full audit report room to grow. */
const maxOutputBytes = 64 * 1024 * 1024

/** What a run of `bun` returned, with absent streams on spawn failure. */
export interface Run {
  readonly status: number | null
  readonly signal: string | null
  readonly stdout: string | undefined
  readonly stderr: string | undefined
  readonly error?: Error & { readonly code?: string }
}

/** The test's environment, without the approvals variable. */
const inherited = (): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(process.env).flatMap(
      ([name, value]): ReadonlyArray<readonly [string, string]> =>
        value === undefined || name === approvalsVariable
          ? []
          : [[name, value]],
    ),
  )

/** Runs `bun` with `args` in `cwd`, with `extra` added to the environment. */
export const runBun = (
  args: ReadonlyArray<string>,
  cwd: string,
  extra: Readonly<Record<string, string>>,
): Run =>
  spawnSync("bun", args, {
    cwd,
    env: { ...inherited(), ...extra },
    encoding: "utf8",
    timeout: runTimeout,
    killSignal: "SIGKILL",
    maxBuffer: maxOutputBytes,
  })

/** Diagnoses failed runs without including the potentially huge report. */
export const describeRun = (run: Run): string =>
  JSON.stringify({
    status: run.status,
    signal: run.signal,
    error: run.error?.code ?? run.error?.message,
    stderr: run.stderr ?? null,
  })

/**
 * Runs `use` on a new directory under the temporary directory, by its
 * canonical path (the audit compares canonical paths), and removes the
 * directory afterwards.
 */
export const withDirectory = <A, E>(
  prefix: string,
  use: (directory: string) => Effect.Effect<A, E>,
): Effect.Effect<A, E> =>
  Effect.acquireUseRelease(
    Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/${prefix}`))),
    use,
    (directory) =>
      Effect.sync(() => {
        rmSync(directory, { recursive: true, force: true })
      }),
  )
