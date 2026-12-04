// The one-attempt waiver rule keeps the original cause of a stop (design
// "Waivers"; review item R01, focused review finding 1). A check that
// could not run, or a file that could not be read, is a failure: the
// attempt fails with that failure and every armed waiver stays armed. Only
// a judgment that the worktree or the recorded file is wrong is a
// refusal, which expires every armed waiver.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { afterFindings } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import {
  armed,
  expiredOf,
  taskCopyOf,
  withCheck,
  stopOf,
} from "./waiver-causes-fixtures.ts"

/** The startup git failure production's check surfaces, unwrapped. */
const startupGitFailure = new GitCommandFailed({
  args: ["worktree", "list"],
  exitCode: Option.none(),
  stderr: "injected",
})

/** The reason of the injected read failure. */
const ioError = "EIO: i/o error, read"

/**
 * An I/O error reading the file at `path`, by either read; every other path
 * reads as usual.
 */
const unreadable = (harness: Harness, path: string): SessionContext => {
  const files = harness.context.capabilities.stateFiles
  const failed = Effect.fail(new StateFileFailed({ path, reason: ioError }))
  return {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      stateFiles: {
        ...files,
        read: (read) => (read === path ? failed : files.read(read)),
        readIfPresent: (read) =>
          read === path ? failed : files.readIfPresent(read),
      },
    },
  }
}

/**
 * Runs `attempt`, which must fail with `expected`, and requires that no waiver
 * expired and nothing launched.
 */
const keepsWaiver = (
  harness: Harness,
  attempt: Effect.Effect<unknown, unknown>,
  expected: object,
) =>
  Effect.gen(function* () {
    expect(yield* stopOf(attempt)).toMatchObject(expected)
    expect(yield* expiredOf(harness)).toEqual([])
    expect(harness.client.launches.length).toBe(0)
  })

const startupGitFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    const attempt = implement(
      withCheck(harness, () => Effect.fail(startupGitFailure)),
      { waive: false },
    )
    yield* keepsWaiver(harness, attempt, startupGitFailure)
  })

const taskReadFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    const attempt = implement(unreadable(harness, yield* taskCopyOf(harness)), {
      waive: false,
    })
    yield* keepsWaiver(harness, attempt, {
      _tag: "StateFileFailed",
      reason: ioError,
    })
  })

const findingsReadFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* armed(harness, Clients.Claude)
    const findingsFile = `${harness.dir}/findings.md`
    const attempt = correct(unreadable(harness, findingsFile), {
      findingsFile,
      waive: false,
      attest: true,
    })
    expect(yield* stopOf(attempt)).toMatchObject({
      _tag: "StateFileFailed",
      reason: ioError,
    })
    expect(yield* expiredOf(harness)).toEqual([])
  })

describe(
  "a check or read that could not run keeps " + "the waiver and its own cause",
  () => {
    it.effect("a startup git failure surfaces as GitCommandFailed", () =>
      withHarness({}, startupGitFails),
    )
    it.effect(
      "an I/O error reading the task copy surfaces as StateFileFailed",
      () => withHarness({}, taskReadFails),
    )
    it.effect(
      "an I/O error reading the findings file surfaces as StateFileFailed",
      () => withHarness({ repository: true }, findingsReadFails),
      repositoryHarnessMillis,
    )
  },
)
