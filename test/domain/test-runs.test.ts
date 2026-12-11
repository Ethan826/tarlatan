// The vocabularies and limits of `tl-test` (dogfood-10 ruling 2): each
// outcome's exit code exactly as the plan fixes it, the limits, and the
// launch file's decoding, which refuses a time limit above the cap.
import { describe, expect, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { Attestations, CloseKinds } from "../../src/domain/session.ts"
import {
  TestArgumentForms,
  TestLaunch,
  TestOutcomes,
  TestRefusalReasons,
  outcomeExitCode,
  testLimits,
} from "../../src/domain/test-runs.ts"

describe("the outcomes and their exit codes", () => {
  it("maps PASSED to INTERRUPTED onto 0 to 6, in the design's order", () => {
    expect([
      outcomeExitCode(TestOutcomes.Passed),
      outcomeExitCode(TestOutcomes.Failed),
      outcomeExitCode(TestOutcomes.Killed),
      outcomeExitCode(TestOutcomes.TimedOut),
      outcomeExitCode(TestOutcomes.Refused),
      outcomeExitCode(TestOutcomes.DidNotStart),
      outcomeExitCode(TestOutcomes.Interrupted),
    ]).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it(
    "keeps every outcome and refusal value distinct from each other and " +
      "from the session's names",
    () => {
      const values = [
        ...Object.values(TestOutcomes),
        ...Object.values(TestRefusalReasons),
        ...Object.values(CloseKinds),
        ...Object.values(Attestations),
      ]
      expect(new Set(values).size).toBe(values.length)
    },
  )
})

describe("the limits (dogfood-10 ruling 2)", () => {
  it("are exactly the plan's", () => {
    expect(testLimits).toEqual({
      maxTimeLimitSeconds: 540,
      maxGraceSeconds: 10,
      graceAfterExitSeconds: 1,
      graceAtEndSeconds: 5,
      defaultMaxFiles: 50,
      tailLines: 60,
      tailBytes: 16384,
    })
  })
})

describe("the launch file", () => {
  const launchWith = (timeLimitSeconds: number) => ({
    worktree: "/w",
    tmpDir: "/t",
    testCommands: [
      {
        name: "unit",
        command: ["node"],
        files: ["t/*.mjs"],
        env: {},
        timeLimitSeconds,
        maxFiles: 1,
        passAs: TestArgumentForms.Files,
      },
    ],
  })
  const decode = Schema.decodeUnknownResult(TestLaunch)

  it("accepts a time limit of 540 seconds", () => {
    expect(Result.isSuccess(decode(launchWith(540)))).toBe(true)
  })

  it.each([541, 0, 1.5])("refuses a time limit of %s seconds", (seconds) => {
    expect(Result.isFailure(decode(launchWith(seconds)))).toBe(true)
  })

  it("refuses a relative worktree and an empty pattern", () => {
    expect(Result.isFailure(decode({ ...launchWith(1), worktree: "w" }))).toBe(
      true,
    )
    const emptyPattern = launchWith(1)
    expect(
      Result.isFailure(
        decode({
          ...emptyPattern,
          testCommands: [{ ...emptyPattern.testCommands[0], files: [""] }],
        }),
      ),
    ).toBe(true)
  })

  it.each([[[""]], [["node", ""]]])(
    "refuses a command with an empty word, %j (review F4)",
    (command) => {
      const launch = launchWith(1)
      expect(
        Result.isFailure(
          decode({
            ...launch,
            testCommands: [{ ...launch.testCommands[0], command }],
          }),
        ),
      ).toBe(true)
    },
  )
})
