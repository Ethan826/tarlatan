// Runs of `tl-test` for the harness: a bounded synchronous run, a started run
// that can be signalled and awaited, and the lines of a finished run's output.
// Split from tl-test-harness.ts.
import { type Subprocess, spawn } from "bun"
import { Duration, Effect } from "effect"
import { spawnSync } from "node:child_process"
import { closeSync, openSync, readFileSync } from "node:fs"
import {
  baseEnv,
  hardKill,
  node,
  runBoundMillis,
  tlTestScript,
} from "./tl-test-environment.ts"
import type { Fixture } from "./tl-test-fixture.ts"

/** What one finished run gave: its exit status, its stdout's lines, the last
 * one, and its wall time. */
export interface Finished {
  readonly status: number | null
  readonly lines: ReadonlyArray<string>
  readonly last: string
  readonly elapsedMillis: number
}

/** The lines of printed text, without the empty one after the final line break.
 * */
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

/** A `tl-test` started in the background: the child and the file its stdout
 * goes to. */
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

/** Waits, bounded, for a background `tl-test` to end, and reads what it
 * printed. */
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
