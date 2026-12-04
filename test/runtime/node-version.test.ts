// The version read of a program by absolute path, as a launch with test
// commands reads Node's (dogfood-11 ruling 4), after dogfood-15's port to
// `main` (dogfood-16, review I4). The real Node on PATH, run through
// `readVersionWith` with an empty environment, still reports a version the
// launch accepts. A program by path that prints past the bound fails with
// `ClientStartFailed`, whose argv is the program and `--version`, after
// running to its own exit with no TERM or SIGPIPE recorded; the launch
// turns any such failure into `NodeUnusable` (src/program/test-launch.ts),
// driven through the launch in test/program/test-launch-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { nodeVersionVerdict } from "../../src/features/test-launch-node.ts"
import {
  readVersionWith,
  readVersionWithin,
} from "../../src/runtime/client-version.ts"
import { node } from "../facade/tl-test-environment.ts"
import {
  cleanRecord,
  loudBin,
  loudExit,
  loudMillis,
  type LoudStream,
  recorded,
  withTemporaryDirectory,
} from "./loud-child.ts"

/** A bound well below what the loud script prints. */
const smallBound = 1024

/** The streams a loud script can print on. */
const streams: ReadonlyArray<LoudStream> = ["stdout", "stderr"]

const nodeVersionReads = (dir: string) =>
  Effect.gen(function* () {
    expect(node.path).not.toBe("")
    const output = yield* readVersionWith({ cwd: dir, env: {} })(node.path)
    expect(output.exitCode).toBe(0)
    expect(output.stdout).toMatch(/^v\d+\.\d+\.\d+\n$/)
    expect(
      Result.isSuccess(
        nodeVersionVerdict(node.path, output.exitCode, output.stdout),
      ),
    ).toBe(true)
  })

const programPastBound = (stream: LoudStream) => (dir: string) =>
  Effect.gen(function* () {
    const program = `${loudBin(dir, "node", stream)}/node`
    const failure = yield* Effect.flip(
      readVersionWithin(smallBound)({ cwd: dir, env: {} })(program),
    )
    expect(Schema.is(ClientStartFailed)(failure)).toBe(true)
    expect(failure.argv).toEqual([program, "--version"])
    expect(failure.reason).toBe(
      `${program} printed more than the ${String(smallBound)} bytes kept and ` +
        `exited with code ${String(loudExit)}`,
    )
    expect(recorded(dir)).toBe(cleanRecord)
  })

const programPastProductionBound = (dir: string) =>
  Effect.gen(function* () {
    const program = `${loudBin(dir, "node", "stdout")}/node`
    const failure = yield* Effect.flip(
      readVersionWith({ cwd: dir, env: {} })(program),
    )
    expect(failure.argv).toEqual([program, "--version"])
    expect(failure.reason).toContain(
      "printed more than the 1048576 bytes kept and exited with code 5",
    )
    expect(recorded(dir)).toBe(cleanRecord)
  })

describe("the version read of a program by path, as of Node", () => {
  it.effect(
    "reads the real Node's version, which the launch accepts",
    () => withTemporaryDirectory(nodeVersionReads),
    loudMillis,
  )

  it.effect(
    "fails past the production bound of 1 MiB, with no signal",
    () => withTemporaryDirectory(programPastProductionBound),
    loudMillis,
  )
})

describe.each(streams)(
  "the version read of a program by path past a small bound on %s",
  (stream) => {
    it.effect(
      "fails typed, with the program's argv, after the program's own exit " +
        "and no signal",
      () => withTemporaryDirectory(programPastBound(stream)),
      loudMillis,
    )
  },
)
