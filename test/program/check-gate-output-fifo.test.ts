// An output file that is not a regular file (finding F1 of review
// mxey853a-cf34g0), through Program with Codex's waiver armed: the review
// reads each output through one open with O_NONBLOCK | O_NOFOLLOW, so a
// FIFO in the file's place, a directory and a link (even one to a file with
// the recorded bytes) each refuse it with `CheckOutputUnreadable`, naming
// the check, the entry and the path, before batch I and expiring the
// waiver. For the FIFO a writer opens its end after `writerDelaySeconds`:
// a blocking read would wait for it, then read no bytes and end
// `CheckOutputChanged` long after `boundMillis`, so the test ends either
// way, well under the harness's time limit. Counterexample: a blocking
// `readFileSync` of the output under the project lock.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Review } from "../../src/domain/session.ts"
import { CheckOutputUnreadable } from "../../src/program/check-output-errors.ts"
import { withChecks } from "./check-gate-steps.ts"
import {
  checkPrinting,
  lastOutput,
  outputPath,
} from "./check-gate-output-fixtures.ts"
import { reviewCommand } from "./gate-steps.ts"
import { afterImplement } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { intendedOf } from "./session-steps.ts"
import { armed, expiresWaiver } from "./waiver-refusals-fixtures.ts"

/** How long the FIFO's writer waits before it opens its end. */
const writerDelaySeconds = 10

/** The longest a review that never blocks may take to refuse. */
const boundMillis = 5_000

/** Whether a failure is exactly `expected`, an unreadable output. */
const sameStop = (expected: CheckOutputUnreadable) => (error: unknown) =>
  Schema.is(CheckOutputUnreadable)(error) &&
  JSON.stringify(error) === JSON.stringify(expected)

/**
 * A session checked with one output, Codex's waiver armed, then `replace`
 * run on the output's path; asserts that a flagless review refuses with
 * exactly `CheckOutputUnreadable` for it before batch I, expiring the
 * waiver, within {@link boundMillis}.
 */
const refusedWhenReplaced =
  (replace: (path: string) => void) => (base: Harness) =>
    Effect.gen(function* () {
      const harness = withChecks(base)
      yield* afterImplement(harness)
      yield* checkPrinting(harness, "built\n")
      yield* armed(harness, Clients.Codex)
      const entry = yield* lastOutput(harness)
      const path = outputPath(entry)
      replace(path)
      const expected = new CheckOutputUnreadable({
        opId: entry.opId,
        index: entry.index,
        path,
      })
      const intents = (yield* intendedOf(harness)).length
      const started = Date.now()
      yield* expiresWaiver(
        harness,
        Clients.Codex,
        reviewCommand(harness, new Review()),
        sameStop(expected),
      )
      expect(Date.now() - started).toBeLessThan(boundMillis)
      expect((yield* intendedOf(harness)).length).toBe(intents)
    })

/**
 * The shell script that starts, in the background, a writer that opens the
 * FIFO at `$1` read-write after {@link writerDelaySeconds} and exits, so a
 * read blocked on the FIFO would end; once the harness's directory is gone
 * the open fails and the writer exits all the same.
 */
const lateWriter =
  `(sleep ${String(writerDelaySeconds)}; exec 3<>"$1") ` +
  ">/dev/null 2>&1 </dev/null &"

/** A FIFO in the output's place, with {@link lateWriter} started on it. */
const asFifo = (path: string) => {
  rmSync(path, { recursive: false, force: false })
  const made = spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" })
  expect(made.status).toBe(0)
  const started = spawnSync("/bin/sh", ["-c", lateWriter, "sh", path], {
    encoding: "utf8",
  })
  expect(started.status).toBe(0)
}

/** A directory in the output's place. */
const directory = (path: string) => {
  rmSync(path, { recursive: false, force: false })
  mkdirSync(path, 0o700)
}

/** A link in the output's place, to a copy holding the recorded bytes. */
const linkToCopy = (path: string) => {
  writeFileSync(`${path}.copy`, readFileSync(path))
  rmSync(path, { recursive: false, force: false })
  symlinkSync(`${path}.copy`, path)
}

describe("an output that is not a regular file (F1 of mxey853a-cf34g0)", () => {
  it.effect(
    "refuses a FIFO in its place at once: CheckOutputUnreadable",
    () => withHarness({ repository: true }, refusedWhenReplaced(asFifo)),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a directory in its place: CheckOutputUnreadable",
    () => withHarness({ repository: true }, refusedWhenReplaced(directory)),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a link to the same bytes: CheckOutputUnreadable",
    () => withHarness({ repository: true }, refusedWhenReplaced(linkToCopy)),
    repositoryHarnessMillis,
  )
})
