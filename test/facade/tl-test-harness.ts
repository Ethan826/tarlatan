// Test helper for running `tl-test` end to end under Node (dogfood-10,
// step 3): Node is found once on PATH and must be Node 26 or later and not
// Bun (`bun --bun` puts a `node` that is Bun first on PATH), and every run
// spawns it by that absolute path on src/facade/tl-test.ts. A fixture is a
// fresh directory under the system's temporary directory holding a
// worktree, the launch's temporary directory, a launch file written by
// hand and a directory for markers. Inside the agent's sandbox the
// temporary directory lies under /private/tmp/claude-<uid>, so these runs
// come back DID NOT START there; the owner's check runs them.
//
// Each fixture's test file is a small `.mjs` script that `node` runs as
// the command, built from the pieces in tl-test-scripts.ts, which this
// module re-exports. A test sends a signal only to the `tl-test` it
// started.
import { type Subprocess, spawn } from "bun"
import { Duration, Effect } from "effect"
import { spawnSync } from "node:child_process"
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import type { TestCommandSpec } from "../../src/domain/test-runs.ts"

/** The bound on one `tl-test` run in these tests, in milliseconds. */
export const runBoundMillis = 60_000

/** The signal that ends a `tl-test` past its bound: one no process can handle (F6 of correction 2). */
export const hardKill = "SIGKILL"

/** `tl-test`'s entry, by its real path. */
export const tlTestScript = realpathSync(
  `${import.meta.dirname}/../../src/facade/tl-test.ts`,
)

/** What `node -p` prints for a candidate: Node's version, or "bun" for Bun's stand-in. */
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

/** The first Node on PATH that is not Bun: its absolute path and major version (0 when none). */
export const node = {
  path: found?.path ?? "",
  major: Number((found?.version ?? "0").split(".")[0]),
}

/** The environment `tl-test` runs with in these tests: PATH and HOME, and nothing of Node's or Bun's. */
export const baseEnv: Readonly<Record<string, string>> = {
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
}

/** One fixture: its root, the worktree, the launch's temporary directory, the launch file and the markers' directory. */
export interface Fixture {
  readonly root: string
  readonly worktree: string
  readonly tmpDir: string
  readonly launch: string
  readonly marks: string
}

/** The one test command most fixtures configure: plain `node` on one `t/*.test.mjs` file. */
export const unitCommand = (
  overrides: Partial<TestCommandSpec> = {},
): TestCommandSpec => ({
  name: "unit",
  command: [node.path],
  files: ["t/*.test.mjs"],
  env: {},
  timeLimitSeconds: 20,
  maxFiles: 1,
  ...overrides,
})

/** Writes `text` at `path` under `root`, making the directories above it. */
export const writeUnder = (root: string, path: string, text: string) => {
  const parts = path.split("/")
  parts.slice(0, -1).reduce((above, part) => {
    const directory = `${above}/${part}`
    if (!existsSync(directory)) mkdirSync(directory)
    return directory
  }, root)
  writeFileSync(`${root}/${path}`, text)
}

/** Makes a fixture with `files` in the worktree and a launch file naming `commands`. */
export const makeFixture = (
  files: Readonly<Record<string, string>>,
  commands: ReadonlyArray<TestCommandSpec> = [unitCommand()],
): Fixture => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tl-test-fixture-`))
  const fixture = {
    root,
    worktree: `${root}/worktree`,
    tmpDir: `${root}/tmp`,
    launch: `${root}/launch.json`,
    marks: `${root}/marks`,
  }
  mkdirSync(fixture.worktree)
  mkdirSync(fixture.tmpDir)
  mkdirSync(fixture.marks)
  Object.entries(files).forEach(([path, text]) => {
    writeUnder(fixture.worktree, path, text)
  })
  writeLaunch(fixture.launch, {
    worktree: fixture.worktree,
    tmpDir: fixture.tmpDir,
    testCommands: commands,
  })
  return fixture
}

/** Writes a launch file by hand, as tarlatan will (dogfood-11). */
export const writeLaunch = (path: string, launch: unknown) => {
  writeFileSync(path, JSON.stringify(launch))
}

/** What one finished run gave: its exit status, its stdout's lines, the last one, and its wall time. */
export interface Finished {
  readonly status: number | null
  readonly lines: ReadonlyArray<string>
  readonly last: string
  readonly elapsedMillis: number
}

/** The lines of printed text, without the empty one after the final line break. */
export const linesOf = (text: string): ReadonlyArray<string> => {
  const lines = text.split("\n")
  return lines[lines.length - 1] === "" ? lines.slice(0, -1) : lines
}

/**
 * Runs `tl-test` on the fixture's launch file with `args`, under Node, and
 * waits for it. Past {@link runBoundMillis} the `tl-test` it started is
 * sent SIGKILL, which it cannot handle, so a lifecycle regression ends
 * the call instead of hanging it (a Vitest timeout cannot interrupt a
 * synchronous call; review finding F6 of correction 2). Its holder then
 * kills the group when fd 3 closes.
 */
export const runTlTest = (
  fixture: Fixture,
  args: ReadonlyArray<string>,
  options: {
    readonly cwd?: string
    readonly env?: Readonly<Record<string, string>>
  } = {},
): Finished =>
  runBounded(
    [tlTestScript, fixture.launch, ...args],
    { cwd: options.cwd ?? fixture.root, env: options.env ?? baseEnv },
    runBoundMillis,
  )

/**
 * Runs Node on `args` and waits for it, sending it SIGKILL once
 * `boundMillis` pass, so the call returns even when the child handles
 * SIGTERM and stays alive. {@link runTlTest}'s bounded run, apart so a
 * test can check the bound itself.
 */
export const runBounded = (
  args: ReadonlyArray<string>,
  where: {
    readonly cwd: string
    readonly env: Readonly<Record<string, string>>
  },
  boundMillis: number,
): Finished & { readonly signal: string | null } => {
  const started = Date.now()
  const result = spawnSync(node.path, args, {
    cwd: where.cwd,
    env: where.env,
    encoding: "utf8",
    timeout: boundMillis,
    killSignal: hardKill,
  })
  const lines = linesOf(result.stdout)
  return {
    status: result.status,
    signal: result.signal,
    lines,
    last: lines[lines.length - 1] ?? "",
    elapsedMillis: Date.now() - started,
  }
}

/** A `tl-test` started in the background: the child and the file its stdout goes to. */
export interface Started {
  readonly child: Subprocess
  readonly stdoutPath: string
  readonly startedAt: number
}

/**
 * Starts `tl-test` in the background with stdout and stderr in files, and
 * SIGKILLs it when the scope ends if it is still running: the only
 * process these tests signal is the `tl-test` they started.
 */
export const startTlTest = (fixture: Fixture, args: ReadonlyArray<string>) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const stdoutPath = `${fixture.root}/stdout`
      const stdout = openSync(stdoutPath, "w")
      const stderr = openSync(`${fixture.root}/stderr`, "w")
      const child = spawn([node.path, tlTestScript, fixture.launch, ...args], {
        cwd: fixture.root,
        env: baseEnv,
        stdin: "ignore",
        stdout,
        stderr,
      })
      closeSync(stdout)
      closeSync(stderr)
      return { child, stdoutPath, startedAt: Date.now() } satisfies Started
    }),
    (started) =>
      Effect.sync(() => {
        if (
          started.child.exitCode === null &&
          started.child.signalCode === null
        )
          started.child.kill("SIGKILL")
      }),
  )

/** Waits, bounded, for a background `tl-test` to end, and reads what it printed. */
export const finished = (started: Started) =>
  Effect.map(
    Effect.timeout(
      Effect.tryPromise({
        try: () => started.child.exited,
        catch: () => "tl-test did not exit" as const,
      }),
      Duration.millis(runBoundMillis),
    ),
    (): Finished => {
      const lines = linesOf(readFileSync(started.stdoutPath, "utf8"))
      return {
        status: started.child.exitCode,
        lines,
        last: lines[lines.length - 1] ?? "",
        elapsedMillis: Date.now() - started.startedAt,
      }
    },
  )

export {
  beatHere,
  beatTimes,
  beats,
  beatsAcross,
  faultOwnGroupByParent,
  hang,
  heartbeatSource,
  killOwnGroupByParent,
  leaveDeafHeartbeat,
  leaveHeartbeat,
  leaveStubbornHeartbeat,
  lingerMillis,
  mark,
  scriptOf,
  signalOwnGroupByParent,
} from "./tl-test-scripts.ts"
