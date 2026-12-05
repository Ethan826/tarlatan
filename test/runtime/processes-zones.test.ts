// The listing's two zones (dogfood-21 owner ruling 1): a UTC listing runs
// `ps` with exactly LC_ALL=C and TZ=UTC0, a local one with exactly LC_ALL=C.
// With the real /bin/ps (finding F2): a control first shows that `ps`
// renders one process's start differently under two child zones, so a mode
// that dropped TZ=UTC0 would be caught even on a machine whose own zone is
// UTC; then the launcher record of this test's own process, built through
// production's own pid and UTC listing, holds `process.pid` and a start
// within 2 seconds of `Date.now() / 1000 - process.uptime()`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { spawnSync } from "node:child_process"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { OpId } from "../../src/domain/ids.ts"
import { LocalZone, UtcZone } from "../../src/domain/launcher.ts"
import { launcherRecord } from "../../src/program/launcher-record.ts"
import {
  ownProcessId,
  psPath,
  readProcesses,
  readProcessesAt,
} from "../../src/runtime/processes.ts"

/** The time budget of each test, in milliseconds, as processes.test.ts's. */
const listingMillis = 15_000

/** Runs `use` with a fresh temporary directory, removed afterwards. */
const withTemporaryDirectory = <A, E>(
  use: (dir: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-ps-zones-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** A fake ps that prints its arguments, then its whole environment. */
const environmentProbe = (dir: string) => {
  const path = `${dir}/ps`
  writeFileSync(
    path,
    '#!/bin/sh\necho "$@"\nexec /usr/bin/env -u PWD -u SHLVL\n',
  )
  chmodSync(path, 0o755)
  return path
}

/**
 * How far the listed start may lie from the clock's, in seconds: the
 * launcher's slack (ruling 2), as the task's test names it.
 */
const startSlackSeconds = 2

/** This process's start as /bin/ps prints it under the child zone `zone`. */
const startTextIn = (zone: string) =>
  spawnSync(psPath, ["-o", "lstart=", "-p", String(process.pid)], {
    cwd: "/",
    env: { LC_ALL: "C", TZ: zone },
    encoding: "utf8",
    timeout: listingMillis,
  }).stdout.trim()

const utcEnvironment = (dir: string) =>
  Effect.map(
    readProcessesAt(environmentProbe(dir))(new UtcZone()),
    (printed) => {
      const [args, ...variables] = printed.trimEnd().split("\n")
      expect(args).toBe("-A -o pid,pgid,stat,lstart,command")
      expect(variables.sort()).toEqual(["LC_ALL=C", "TZ=UTC0"])
    },
  )

const localEnvironment = (dir: string) =>
  Effect.map(
    readProcessesAt(environmentProbe(dir))(new LocalZone()),
    (printed) => {
      expect(printed).toBe("-A -o pid,pgid,stat,lstart,command\nLC_ALL=C\n")
    },
  )

describe("the listing's zones", () => {
  it.effect(
    "runs ps with exactly LC_ALL=C and TZ=UTC0 for a UTC listing",
    () => withTemporaryDirectory(utcEnvironment),
    listingMillis,
  )

  it.effect(
    "runs ps with exactly LC_ALL=C for a local listing",
    () => withTemporaryDirectory(localEnvironment),
    listingMillis,
  )

  it("control: /bin/ps renders a start in the zone of its child's TZ", () => {
    const pacific = startTextIn("America/Los_Angeles")
    const kolkata = startTextIn("Asia/Kolkata")
    expect(pacific).not.toBe("")
    expect(kolkata).not.toBe("")
    expect(pacific).not.toBe(kolkata)
  })

  it.effect(
    "records this process's own pid and UTC start within 2 s",
    () => ownStartWithinSlack,
    listingMillis,
  )
})

/**
 * The launcher record of this test's own process, built as a launch builds
 * it (production's `ownProcessId` and UTC `readProcesses`): its pid is
 * `process.pid`, and its start, decoded from the real UTC listing, lies
 * within 2 seconds of `Date.now() / 1000 - process.uptime()`.
 */
const ownStartWithinSlack = Effect.gen(function* () {
  const record = yield* launcherRecord(
    { readProcesses, ownProcessId },
    OpId.make("op-zones"),
  )
  const expected = Date.now() / 1000 - process.uptime()
  expect(record.pid).toBe(process.pid)
  expect(Option.isSome(record.startedAt)).toBe(true)
  expect(
    Option.map(
      record.startedAt,
      (seconds) => Math.abs(seconds - expected) <= startSlackSeconds,
    ),
  ).toEqual(Option.some(true))
})
