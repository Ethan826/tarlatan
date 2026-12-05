// No output limit ends in a signal (dogfood-15, owner rulings 1 and 3).
// git and the version read each start a script that prints about 4 MiB,
// four times `execFile`'s 1 MiB default, on stdout or on stderr, and
// exits 5; `ps` starts one that prints a byte past its 64 MiB production
// bound, the `maxBuffer` v0.2.2 gave `execFile`. Each start reports the
// script's own exit, and the script records no TERM and a writer that
// finished (no SIGPIPE). git keeps every byte. `ps` and the version read
// keep a bound, and past it, whether the production one or a small one a
// test passes, fail with their typed error naming the bound, still after
// the script's own exit. git's decoding of split characters is in
// git-split-output.test.ts; a signal from another process and a start
// that fails are in child-ending.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { LocalZone } from "../../src/domain/launcher.ts"
import {
  ClientStartFailed,
  ProcessReadFailed,
} from "../../src/domain/process.ts"
import {
  readClientVersionWith,
  readClientVersionWithin,
} from "../../src/runtime/client-version.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  maxListingBytes,
  readProcessesAt,
} from "../../src/runtime/processes.ts"
import {
  cleanRecord,
  loudBin,
  loudBytes,
  loudExit,
  loudMillis,
  type LoudStream,
  recorded,
  withTemporaryDirectory,
} from "./loud-child.ts"

/** A bound well below what the loud script prints. */
const smallBound = 1024

/** A bound above what the loud script prints: 8 MiB. */
const roomyBound = 8 * 1_048_576

/** The streams a loud script can print on. */
const streams: ReadonlyArray<LoudStream> = ["stdout", "stderr"]

/** The text a stream printed, from an output with both. */
const printedOn = (
  output: { readonly stdout: string; readonly stderr: string },
  stream: LoudStream,
) => (stream === "stdout" ? output.stdout : output.stderr)

const gitReportsOwnExit = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    const bin = loudBin(dir, "git", stream)
    const output = yield* startGit({ cwd: dir, args: [], env: { PATH: bin } })
    expect(output.exitCode).toBe(loudExit)
    expect(printedOn(output, stream)).toBe("\0".repeat(loudBytes))
    expect(recorded(dir)).toBe(cleanRecord)
  })

/** One byte past the listing's production bound of 64 MiB, which v0.2.2 passed
 * to `execFile` as `maxBuffer`. */
const pastListingBound = maxListingBytes + 1

const listingPastProductionBound = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    expect(maxListingBytes).toBe(67_108_864)
    const bin = loudBin(dir, "ps", stream, pastListingBound)
    const failure = yield* Effect.flip(
      readProcessesAt(`${bin}/ps`)(new LocalZone()),
    )
    expect(Schema.is(ProcessReadFailed)(failure)).toBe(true)
    expect(failure.reason).toContain(
      `ps printed more than the 67108864 bytes kept and exited with code ` +
        String(loudExit),
    )
    expect(recorded(dir)).toBe(cleanRecord)
  })

const versionReportsOwnExit = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    const bin = loudBin(dir, Clients.Claude, stream)
    const output = yield* readClientVersionWithin(roomyBound)({
      cwd: dir,
      env: { PATH: bin },
    })(Clients.Claude)
    expect(output.exitCode).toBe(loudExit)
    expect(printedOn(output, stream)).toBe("\0".repeat(loudBytes))
    expect(recorded(dir)).toBe(cleanRecord)
  })

describe.each(streams)(
  "a child printing about 4 MiB on %s runs to its own exit",
  (stream) => {
    it.effect(
      "startGit reports exit 5 with every byte, and git recorded no TERM or " +
        "SIGPIPE",
      () => withTemporaryDirectory(gitReportsOwnExit(stream)),
      loudMillis,
    )

    it.effect(
      "the version read reports exit 5 within its bound, and the client " +
        "recorded no TERM or SIGPIPE",
      () => withTemporaryDirectory(versionReportsOwnExit(stream)),
      loudMillis,
    )
  },
)

const listingPastBound = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    const bin = loudBin(dir, "ps", stream)
    const failure = yield* Effect.flip(
      readProcessesAt(`${bin}/ps`, smallBound)(new LocalZone()),
    )
    expect(Schema.is(ProcessReadFailed)(failure)).toBe(true)
    expect(failure.reason).toContain(
      `ps printed more than the ${String(smallBound)} bytes kept and exited ` +
        `with code ${String(loudExit)}`,
    )
    expect(recorded(dir)).toBe(cleanRecord)
  })

const versionPastBound = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    const bin = loudBin(dir, Clients.Codex, stream)
    const read = readClientVersionWithin(smallBound)({
      cwd: dir,
      env: { PATH: bin },
    })
    const failure = yield* Effect.flip(read(Clients.Codex))
    expect(Schema.is(ClientStartFailed)(failure)).toBe(true)
    expect(failure.reason).toContain(
      `printed more than the ${String(smallBound)} bytes kept and exited ` +
        `with code ${String(loudExit)}`,
    )
    expect(recorded(dir)).toBe(cleanRecord)
  })

const productionVersionPastBound = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    const bin = loudBin(dir, Clients.Claude, stream)
    const failure = yield* Effect.flip(
      readClientVersionWith({ cwd: dir, env: { PATH: bin } })(Clients.Claude),
    )
    expect(failure.reason).toContain(
      "printed more than the 1048576 bytes kept and exited with code 5",
    )
    expect(recorded(dir)).toBe(cleanRecord)
  })

describe.each(streams)(
  "past its bound on %s, a bounded read fails by name and the child runs to " +
    "its own exit",
  (stream) => {
    it.effect(
      "the listing fails with ProcessReadFailed naming the bound",
      () => withTemporaryDirectory(listingPastBound(stream)),
      loudMillis,
    )

    it.effect(
      "the version read fails with ClientStartFailed naming the bound",
      () => withTemporaryDirectory(versionPastBound(stream)),
      loudMillis,
    )
  },
)

describe.each(streams)(
  "past its production bound on %s, a bounded read fails by name and the " +
    "child runs to its own exit",
  (stream) => {
    it.effect(
      "the listing's bound is 64 MiB, and a ps printing one byte more fails " +
        "naming it, with no TERM or SIGPIPE",
      () => withTemporaryDirectory(listingPastProductionBound(stream)),
      loudMillis,
    )

    it.effect(
      "the version read's bound is 1 MiB, and a client past it still exits " +
        "by its own code",
      () => withTemporaryDirectory(productionVersionPastBound(stream)),
      loudMillis,
    )
  },
)
