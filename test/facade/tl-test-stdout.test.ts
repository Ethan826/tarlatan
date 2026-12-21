// `tl-test`'s stdout that never drains, end to end under Node (the
// owner's ruling R4(b); correction 3, F1): stdout is a FIFO whose reader
// stays open and never reads, filled before `tl-test` starts, and handed
// to it as a blocking descriptor. `tl-test` must give up after the print's
// 30-second deadline and exit 74, rather than block in a write for ever.
// The counterexample, a stdout that takes the line, is in
// tl-test-launch.test.ts ("exits with the outcome's code when stdout takes
// the line").
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect, Result } from "effect"
import { spawn } from "bun"
import { spawnSync } from "node:child_process"
import { closeSync, constants, openSync, writeSync } from "node:fs"
import { printDeadlineSeconds } from "../../src/runtime/test-stdout.ts"
import { scriptOf } from "./tl-test-harness.ts"
import {
  baseEnv,
  node,
  runBoundMillis,
  tlTestScript,
} from "./tl-test-environment.ts"
import { makeFixture } from "./tl-test-fixture.ts"

/** The bound on the test, in milliseconds: the deadline, the run and room to
 * spare. */
const testMillis = 120_000

/** The print's deadline in milliseconds. */
const deadlineMillis = printDeadlineSeconds * 1000

/** How long past the deadline `tl-test` may take to exit, the run's own second
 * of grace included, in milliseconds. */
const slackMillis = 15_000

/** Whether a thrown value is a write that would block. */
const wouldBlock = (cause: unknown) =>
  typeof cause === "object" &&
  cause !== null &&
  "code" in cause &&
  (cause.code === "EAGAIN" || cause.code === "EWOULDBLOCK")

/**
 * Fills the pipe behind the nonblocking `descriptor` until it takes not
 * one byte more: large writes first, so a pipe that grows its buffer
 * (macOS) grows to its largest, then single bytes.
 */
const fill = (descriptor: number) => {
  ;[65536, 4096, 1].forEach((size) => {
    fillWith(descriptor, new Uint8Array(size).fill(0x2e))
  })
}

/**
 * Writes `chunk` to `descriptor` until a write would block, or takes
 * nothing; any other failure fails the test.
 */
const fillWith = (descriptor: number, chunk: Uint8Array): void => {
  const written = Result.try(() =>
    writeSync(descriptor, chunk, 0, chunk.byteLength),
  )
  if (Result.isFailure(written)) {
    expect(wouldBlock(written.failure)).toBe(true)
    return
  }
  if (written.success > 0) fillWith(descriptor, chunk)
}

describe("a stdout that never drains (R4(b), F1 of correction 3)", () => {
  it.live(
    "exits 74 once the print's deadline passes, without blocking in a write",
    () =>
      Effect.gen(function* () {
        const made = makeFixture({
          "t/a.test.mjs": scriptOf("process.exit(0);"),
        })
        const fifo = `${made.root}/stdout-fifo`
        expect(spawnSync("mkfifo", [fifo], { encoding: "utf8" }).status).toBe(0)
        const reader = openSync(fifo, constants.O_RDONLY | constants.O_NONBLOCK)
        const filler = openSync(fifo, constants.O_WRONLY | constants.O_NONBLOCK)
        fill(filler)
        const stdout = openSync(fifo, constants.O_WRONLY)
        const stderr = openSync(`${made.root}/stderr`, "w")
        const startedAt = Date.now()
        const child = spawn(
          [node.path, tlTestScript, made.launch, "unit", "t/a.test.mjs"],
          {
            cwd: made.root,
            env: baseEnv,
            stdin: "ignore",
            stdout,
            stderr,
          },
        )
        closeSync(stdout)
        closeSync(stderr)
        const killIfRunning = () => {
          if (child.exitCode === null && child.signalCode === null)
            child.kill("SIGKILL")
        }
        yield* Effect.ensuring(
          Effect.timeout(
            Effect.tryPromise({
              try: () => child.exited,
              catch: () => "tl-test did not exit" as const,
            }),
            Duration.millis(deadlineMillis + runBoundMillis),
          ),
          Effect.sync(killIfRunning),
        )
        const elapsedMillis = Date.now() - startedAt
        closeSync(filler)
        closeSync(reader)
        expect(child.exitCode).toBe(74)
        expect(elapsedMillis).toBeGreaterThanOrEqual(deadlineMillis)
        expect(elapsedMillis).toBeLessThan(deadlineMillis + slackMillis)
      }),
    testMillis,
  )
})
