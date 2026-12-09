// A spawn that throws instead of starting (gate mxgn2izy-fbgl2w, F1;
// dogfood-33 ruling 2): Bun 1.4.5 refuses a NUL in argv by throwing from
// `spawn` itself, before any child exists. The start fails with
// `ClientStartFailed` carrying the thrown reason, not with a defect, and
// the raw file's descriptor, opened before the spawn, is closed exactly
// once. Counterexamples: the throw escaping as a defect (which bypasses
// Program's start-failure handling and leaves the launch's temporary
// directory behind); the descriptor left open. New behavior; at the base
// (fe5c0d1) the throw is a defect.
import { describe, expect } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { startTimeOf } from "../../src/format/ps.ts"
import type { RawFileCalls } from "../../src/runtime/client-launch.ts"
import { localRawFile } from "../../src/runtime/raw-output.ts"
import { startClientSpawning } from "../../src/runtime/spawn.ts"
import { noListing, startClientWithoutListing } from "./client-start.ts"
import { inDirectory, launchIn } from "./spawn-fixtures.ts"
import { thrownReason, throwingSpawn } from "./spawn-throwing.ts"

/** The local raw-file calls, recording each descriptor opened and closed. */
const recordingFiles = () => {
  const opened: Array<number> = []
  const closed: Array<number> = []
  const files: RawFileCalls = {
    ...localRawFile,
    open: (path) => {
      const descriptor = localRawFile.open(path)
      opened.push(descriptor)
      return descriptor
    },
    close: (descriptor) => {
      closed.push(descriptor)
      localRawFile.close(descriptor)
    },
  }
  return { files, opened, closed }
}

const throwFailsTheStart = (dir: string) =>
  Effect.gen(function* () {
    const recorded = recordingFiles()
    const start = startClientSpawning(recorded.files, throwingSpawn)(
      noListing,
      startTimeOf,
    )
    const argv = ["/bin/echo", "a"] as const
    const exit = yield* Effect.exit(start(launchIn(dir, argv)))
    expect(thrownReason).not.toBe("")
    expect(exit).toEqual(
      Exit.fail(new ClientStartFailed({ argv, reason: thrownReason })),
    )
    expect(recorded.opened).toHaveLength(1)
    expect(recorded.closed).toEqual(recorded.opened)
  })

const nulFailsTheStart = (dir: string) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(
      startClientWithoutListing(launchIn(dir, ["/bin/echo", "a\u0000b"])),
    )
    expect(Exit.hasDies(exit)).toBe(false)
    const failure = Exit.findErrorOption(exit)
    expect(Option.exists(failure, Schema.is(ClientStartFailed))).toBe(true)
  })

describe("startClientSpawning (gate mxgn2izy-fbgl2w, F1)", () => {
  inDirectory(
    "fails with ClientStartFailed and closes the raw file when spawn throws",
    throwFailsTheStart,
  )
  inDirectory(
    "fails with ClientStartFailed for a NUL in argv",
    nulFailsTheStart,
  )
})
