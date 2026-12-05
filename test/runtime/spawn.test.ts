// Starting a client (plan "Injected capabilities", `StartClient`): a real
// child in a new process group, with exactly the environment given,
// stdout streamed as lines, every byte of output appended to the raw
// file, the leader's start time read once, and the exit reported. Every
// child here ends on its own (by finishing, by a release file, or by
// signaling itself), and every test waits for its exit. Tarlatan never
// signals.
import { describe, expect } from "@effect/vitest"
import { Effect, Option, Schema, Stream } from "effect"
import { readFileSync, realpathSync } from "node:fs"
import { LocalZone } from "../../src/domain/launcher.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import { decodePs, startTimeOf } from "../../src/format/ps.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { startClientOver } from "../../src/runtime/spawn.ts"
import { localRawFile } from "../../src/runtime/raw-output.ts"
import { RawOutputFailed } from "../../src/runtime/client-launch.ts"
import { noListing, startRealClient } from "./client-start.ts"
import {
  inDirectory,
  launchIn,
  textsOf,
  runToEnd,
  waitForRelease,
  withRelease,
  releasing,
} from "./spawn-fixtures.ts"

const leadsNewGroup = (dir: string) =>
  withRelease(dir, (release) => leadsNewGroupReleasing(dir, release))

const leadsNewGroupReleasing = (dir: string, release: string) =>
  Effect.gen(function* () {
    const script = `echo $$; /bin/ps -o pgid= -p $$; ${waitForRelease}`
    const running = yield* startRealClient(
      launchIn(dir, ["/bin/sh", "-c", script, "leader", release]),
    )
    const readListing = Effect.flatMap(readProcesses(new LocalZone()), (text) =>
      Effect.fromResult(decodePs(text)),
    )
    const listed = yield* releasing(running, release, readListing)
    const lines = textsOf(yield* Stream.runCollect(running.lines))
    expect(running.pgid).toBe(running.pid)
    expect(lines.map((line) => Number(line.trim()))).toEqual([
      running.pid,
      running.pid,
    ])
    const row = listed.find((each) => each.pid === running.pid)
    expect(row?.pgid).toBe(running.pid)
    expect(running.leaderStartedAt).toEqual(Option.some(row?.startedAt))
    expect(yield* running.exit).toEqual({
      code: Option.some(0),
      signal: Option.none(),
    })
  })

const passesExactEnvironment = (dir: string) =>
  Effect.gen(function* () {
    const given = { ONLY: "this", GIT_DIR: "/passed/as/given" }
    const { lines } = yield* runToEnd({
      ...launchIn(dir, ["/usr/bin/env"]),
      env: given,
    })
    expect([...lines].sort()).toEqual(["GIT_DIR=/passed/as/given", "ONLY=this"])
  })

const clientEnvironmentHasNoGit = (dir: string) =>
  Effect.gen(function* () {
    const parent = {
      PATH: "/usr/bin:/bin",
      GIT_DIR: "/repo/.git",
      GIT_WORK_TREE: "/repo",
      KEEP: "yes",
    }
    const { lines } = yield* runToEnd({
      ...launchIn(dir, ["/usr/bin/env"]),
      env: clientEnvironment(parent),
    })
    expect([...lines].sort()).toEqual(["KEEP=yes", "PATH=/usr/bin:/bin"])
  })

const runsInDirectory = (dir: string) =>
  Effect.gen(function* () {
    const { lines } = yield* runToEnd(launchIn(dir, ["/bin/pwd"]))
    expect(lines).toEqual([realpathSync(dir)])
  })

/** Raw file calls whose `append` fails as a write to a closed descriptor does.
 * */
const failingAppend = {
  ...localRawFile,
  append: (_descriptor: number, bytes: Uint8Array) => {
    localRawFile.append(-1, bytes)
  },
}

/** Raw file calls whose `close` fails as closing a closed descriptor does. */
const failingClose = {
  ...localRawFile,
  close: (descriptor: number) => {
    localRawFile.close(descriptor)
    localRawFile.close(descriptor)
  },
}

const exitFailsWhenRawWriteFails = (dir: string) =>
  Effect.gen(function* () {
    const start = startClientOver(failingAppend)(noListing, startTimeOf)
    const running = yield* start(launchIn(dir, ["/usr/bin/seq", "1", "3"]))
    expect(textsOf(yield* Stream.runCollect(running.lines))).toEqual([
      "1",
      "2",
      "3",
    ])
    const failure = yield* Effect.flip(running.exit)
    expect(Schema.is(RawOutputFailed)(failure)).toBe(true)
    expect(failure.rawPath).toBe(`${dir}/raw`)
  })

const exitFailsWhenRawCloseFails = (dir: string) =>
  Effect.gen(function* () {
    const running = yield* startClientOver(failingClose)(
      noListing,
      startTimeOf,
    )(launchIn(dir, ["/bin/echo", "x"]))
    expect(Schema.is(RawOutputFailed)(yield* Effect.flip(running.exit))).toBe(
      true,
    )
    expect(readFileSync(`${dir}/raw`, "utf8")).toBe("x\n")
  })

/**
 * Stdin reads from /dev/null for every client (dogfood-9 owner ruling 2):
 * `cat` reaches end of input at once and copies nothing, and the
 * descriptor is the character device /dev/null itself, not a pipe or the
 * test runner's terminal. An inherited or piped stdin would either hang
 * `cat` past the budget or fail the device comparison.
 */
const stdinIsDevNull = (dir: string) =>
  Effect.gen(function* () {
    const script =
      'cat; echo "end"; if [ /dev/stdin -ef /dev/null ]; then echo "stdin is ' +
      '/dev/null"; fi'
    const { lines, exit } = yield* runToEnd(
      launchIn(dir, ["/bin/sh", "-c", script]),
    )
    expect(lines).toEqual(["end", "stdin is /dev/null"])
    expect(exit).toEqual({ code: Option.some(0), signal: Option.none() })
  })

describe("startClientOver", () => {
  inDirectory(
    "streams every line but fails the exit when the raw file cannot be written",
    exitFailsWhenRawWriteFails,
  )

  inDirectory(
    "fails the exit when the raw file cannot be closed",
    exitFailsWhenRawCloseFails,
  )
})

describe("startClientWith", () => {
  inDirectory(
    "starts the leader of a new process group and reads its start time",
    leadsNewGroup,
  )

  inDirectory("passes exactly the environment given", passesExactEnvironment)

  inDirectory(
    "passes no GIT_* variable when the environment is the client environment",
    clientEnvironmentHasNoGit,
  )

  inDirectory("runs in the given directory", runsInDirectory)

  inDirectory("gives the client /dev/null as stdin", stdinIsDevNull)
})
