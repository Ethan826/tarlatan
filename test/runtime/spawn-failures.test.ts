// `startClientWith` failures: a missing executable, a missing directory or an
// unwritable raw file fails the start, and the start time is read through the
// injected listing, or left unread when the listing fails.
// Split from spawn.test.ts; its full header is in spawn.test.ts.
import { describe, expect } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import {
  ClientStartFailed,
  ProcessReadFailed,
} from "../../src/domain/process.ts"
import { startTimeOf } from "../../src/format/ps.ts"
import { startClientWith } from "../../src/runtime/spawn.ts"
import { inDirectory, startClient, launchIn } from "./spawn-fixtures.ts"

const failsForMissingExecutable = (dir: string) =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      startClient(launchIn(dir, [`${dir}/no-such-client`, "--flag"])),
    )
    expect(Schema.is(ClientStartFailed)(failure)).toBe(true)
    expect(failure.argv).toEqual([`${dir}/no-such-client`, "--flag"])
  })

const failsForMissingDirectory = (dir: string) =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      startClient({ ...launchIn(dir, ["/bin/pwd"]), cwd: `${dir}/missing` }),
    )
    expect(Schema.is(ClientStartFailed)(failure)).toBe(true)
  })

const failsForUnwritableRaw = (dir: string) =>
  Effect.gen(function* () {
    const launch = {
      ...launchIn(dir, ["/bin/sh", "-c", `echo ran > "${dir}/ran"`]),
      rawPath: `${dir}/missing/raw`,
    }
    const failure = yield* Effect.flip(startClient(launch))
    expect(Schema.is(ClientStartFailed)(failure)).toBe(true)
  })

const startUnreadWhenListingFails = (dir: string) =>
  Effect.gen(function* () {
    const failing = () =>
      Effect.fail(new ProcessReadFailed({ reason: "no ps" }))
    const running = yield* startClientWith(
      failing,
      startTimeOf,
    )(launchIn(dir, ["/bin/sh", "-c", "exit 0"]))
    expect(running.leaderStartedAt).toEqual(Option.none())
    expect(yield* running.exit).toEqual({
      code: Option.some(0),
      signal: Option.none(),
    })
  })

const startFromInjectedReading = (dir: string) =>
  Effect.gen(function* () {
    const listing = () => Effect.succeed("listing")
    const reading = (text: string, pid: number) =>
      Option.some(`${text} ${String(pid)}`)
    const running = yield* startClientWith(
      listing,
      reading,
    )(launchIn(dir, ["/bin/sh", "-c", "exit 0"]))
    expect(running.leaderStartedAt).toEqual(
      Option.some(`listing ${String(running.pid)}`),
    )
    expect(Result.isSuccess(yield* Effect.result(running.exit))).toBe(true)
  })

describe("startClientWith", () => {
  inDirectory(
    "fails when the executable does not exist",
    failsForMissingExecutable,
  )

  inDirectory(
    "fails when the directory does not exist",
    failsForMissingDirectory,
  )

  inDirectory("fails when the raw file cannot be opened", failsForUnwritableRaw)

  inDirectory(
    "records no start time when the listing cannot be read",
    startUnreadWhenListingFails,
  )

  inDirectory(
    "reads the start time through the injected listing and reading",
    startFromInjectedReading,
  )
})
