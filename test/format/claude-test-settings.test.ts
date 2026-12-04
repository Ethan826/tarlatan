// The editing profile with test commands (dogfood-11 ruling 5; design
// "The profile"): the whole rendered settings object, written out, so a
// rule added, dropped or moved fails; the second guard; and the
// two-argument template left as it was.
import { describe, expect, it } from "@effect/vitest"
import { Formatter, Option, Result } from "effect"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"
import {
  claudeEditingSettings,
  ProfilePathUnsafe,
} from "../../src/format/claude-settings.ts"
import {
  claudeTestSettings,
  testProfileRefusal,
  TestCommandRefused,
} from "../../src/format/claude-test-settings.ts"
import {
  identity,
  stateDir,
  tarlatanRoot,
  unit,
  tests,
  plan,
  expectedProfile,
} from "./claude-test-settings-fixtures.ts"

describe("claudeTestSettings (dogfood-11 ruling 5)", () => {
  it(
    "renders the whole profile: the launcher rule last, allowWrite sorted " +
      "and unique, denyWrite extended",
    () => {
      expect(claudeTestSettings(identity, ["bun run verify"], tests)).toEqual(
        Result.succeed(
          `${Formatter.formatJson(expectedProfile, { space: 2 })}\n`,
        ),
      )
    },
  )

  it("gives the same bytes for the same inputs", () => {
    expect(claudeTestSettings(identity, [], tests)).toEqual(
      claudeTestSettings(identity, [], tests),
    )
  })

  it("leaves the two-argument template as it was", () => {
    const without = Result.getOrElse(
      claudeEditingSettings(identity, ["bun run verify"]),
      () => "",
    )
    expect(without).not.toContain("tl-test")
    expect(without).not.toContain("allowWrite")
  })

  it(
    "refuses a test command the decoder would refuse, as a second " + "guard",
    () => {
      expect(
        claudeTestSettings(identity, [], {
          ...tests,
          testCommands: [{ ...unit, command: ["curl", "x"] }],
        }),
      ).toEqual(
        Result.fail(
          new TestCommandRefused({
            reason: 'the test command at index 0 ("unit") runs curl',
          }),
        ),
      )
    },
  )

  it.each([
    [
      "the launcher",
      { launcher: "/Users/o/state dir/tl-test.sh" },
      "/Users/o/state dir/tl-test.sh",
    ],
    [
      "the temporary directory",
      { tmpDir: "/Users/o/scratch/a*b" },
      "/Users/o/scratch/a*b",
    ],
    [
      "a writable path",
      { writablePaths: ["/Users/o/.cache/a(b)"] },
      "/Users/o/.cache/a(b)",
    ],
  ])("refuses an unplain path: %s", (_name, override, path) => {
    expect(claudeTestSettings(identity, [], { ...tests, ...override })).toEqual(
      Result.fail(new ProfilePathUnsafe({ path })),
    )
  })

  it("refuses a worktree inside the state directory", () => {
    const inside: RecordedGitIdentity = {
      ...identity,
      path: `${stateDir}/worktree`,
    }
    expect(claudeTestSettings(inside, [], tests)).toEqual(
      Result.fail(new ProfilePathUnsafe({ path: `${stateDir}/worktree` })),
    )
  })

  it(
    "refuses a worktree inside tarlatan's root, which the profile denies " +
      "writing (review finding F6)",
    () => {
      const inside: RecordedGitIdentity = {
        ...identity,
        path: `${tarlatanRoot}/wt`,
      }
      expect(claudeTestSettings(inside, [], tests)).toEqual(
        Result.fail(new ProfilePathUnsafe({ path: `${tarlatanRoot}/wt` })),
      )
      expect(testProfileRefusal(inside, [], plan)).toEqual(
        Option.some(new ProfilePathUnsafe({ path: `${tarlatanRoot}/wt` })),
      )
    },
  )
})
