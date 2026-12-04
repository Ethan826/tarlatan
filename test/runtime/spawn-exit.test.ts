// `startClientWith` output and exit: stdout streams in order, both streams are
// appended to the raw file, the exit code or signal is reported, and nothing
// is signaled when the consumer is interrupted.
// Split from spawn.test.ts; its full header is in spawn.test.ts.
import { describe, expect } from "@effect/vitest"
import { Effect, Fiber, Option, Stream } from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import {
  inDirectory,
  startClient,
  launchIn,
  runToEnd,
  waitForRelease,
  withRelease,
  releasing,
} from "./spawn-fixtures.ts"

const streamsInOrderAndRecordsAll = (dir: string) =>
  Effect.gen(function* () {
    const expected = Array.from({ length: 20000 }, (_, index) =>
      String(index + 1),
    )
    const { lines } = yield* runToEnd(
      launchIn(dir, ["/usr/bin/seq", "1", "20000"]),
    )
    expect(lines).toEqual(expected)
    expect(readFileSync(`${dir}/raw`, "utf8")).toBe(`${expected.join("\n")}\n`)
  })

const recordsStderrAndAppends = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/raw`, "earlier\n")
    const script = "echo out; echo err >&2; printf last"
    const { lines } = yield* runToEnd(launchIn(dir, ["/bin/sh", "-c", script]))
    expect(lines).toEqual(["out", "last"])
    const raw = readFileSync(`${dir}/raw`, "utf8")
    expect(raw.startsWith("earlier\n")).toBe(true)
    expect(
      [...raw.slice("earlier\n".length).matchAll(/out\n|err\n|last/g)]
        .map((match) => match[0])
        .sort(),
    ).toEqual(["err\n", "last", "out\n"])
    expect(raw.length).toBe("earlier\nout\nerr\nlast".length)
  })

const reportsExitCode = (dir: string) =>
  Effect.gen(function* () {
    const { exit } = yield* runToEnd(launchIn(dir, ["/bin/sh", "-c", "exit 3"]))
    expect(exit).toEqual({ code: Option.some(3), signal: Option.none() })
  })

const reportsSignal = (dir: string) =>
  Effect.gen(function* () {
    const { exit } = yield* runToEnd(
      launchIn(dir, ["/bin/sh", "-c", "kill -TERM $$"]),
    )
    expect(exit).toEqual({
      code: Option.none(),
      signal: Option.some("SIGTERM"),
    })
  })

const signalsNothing = (dir: string) =>
  withRelease(dir, (release) => signalsNothingReleasing(dir, release))

const signalsNothingReleasing = (dir: string, release: string) =>
  Effect.gen(function* () {
    const trap =
      `trap 'echo signaled > "${dir}/signaled"; exit 9' HUP INT ` +
      `QUIT TERM USR1 USR2 PIPE`
    const script = `${trap}; echo ready; ${waitForRelease}`
    const running = yield* startClient(
      launchIn(dir, ["/bin/sh", "-c", script, "trapping", release]),
    )
    const interruptConsumer = Effect.flatMap(
      Effect.forkChild(Stream.runCollect(running.lines)),
      Fiber.interrupt,
    )
    yield* releasing(running, release, interruptConsumer)
    expect(yield* running.exit).toEqual({
      code: Option.some(0),
      signal: Option.none(),
    })
    expect(existsSync(`${dir}/signaled`)).toBe(false)
  })

describe("startClientWith", () => {
  inDirectory(
    "streams stdout lines in order and writes them all to the raw file",
    streamsInOrderAndRecordsAll,
  )

  inDirectory(
    "appends stdout and stderr to the raw file and streams stdout only",
    recordsStderrAndAppends,
  )

  inDirectory("reports the exit code", reportsExitCode)

  inDirectory("reports the signal that ended the leader", reportsSignal)

  inDirectory(
    "signals nothing, even when the consumer of the lines is interrupted",
    signalsNothing,
  )
})
