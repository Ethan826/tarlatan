// `claudeTestSettings` and `testProfileRefusal`: refusals before admission (an
// aliased worktree, an unplain writable path, a refused test or check command),
// an invalid pattern range, and the whole profile when identities show nothing.
// Split from claude-test-settings.test.ts; its full header is in
// claude-test-settings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Formatter, Option, Result } from "effect"
import type { RecordedGitIdentity } from "../../src/domain/session.ts"
import {
  CheckCommandRefused,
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
  dataVolume,
  throughDataVolume,
  unit,
  tests,
  plan,
  expectedProfile,
} from "./claude-test-settings-fixtures.ts"

describe("claudeTestSettings (dogfood-11 ruling 5)", () => {
  it(
    "refuses before admission a worktree spelled through " +
      "/System/Volumes/Data in the state directory (ruling R2)",
    () => {
      const aliased: RecordedGitIdentity = {
        ...identity,
        path: `${dataVolume}${stateDir}/worktree`,
      }
      expect(
        testProfileRefusal(aliased, [], {
          ...plan,
          identityOf: throughDataVolume,
        }),
      ).toEqual(Option.some(new ProfilePathUnsafe({ path: aliased.path })))
      expect(testProfileRefusal(aliased, [], plan)).toEqual(Option.none())
    },
  )

  it(
    "renders the whole profile when the identities show nothing " + "denied",
    () => {
      expect(
        claudeTestSettings(identity, ["bun run verify"], {
          ...tests,
          identityOf: throughDataVolume,
        }),
      ).toEqual(
        Result.succeed(
          `${Formatter.formatJson(expectedProfile, { space: 2 })}\n`,
        ),
      )
    },
  )

  it(
    "refuses an invalid pattern range as the decoder does (review finding " +
      "F5)",
    () => {
      expect(
        claudeTestSettings(identity, [], {
          ...tests,
          testCommands: [{ ...unit, files: ["t/[z-a].ts"] }],
        }),
      ).toEqual(
        Result.fail(
          new TestCommandRefused({
            reason:
              'the test command at index 0 ("unit") has the file pattern ' +
              '"t/[z-a].ts", which cannot be compiled',
          }),
        ),
      )
    },
  )
})

describe(
  "testProfileRefusal before admission (ruling 3; review finding " + "F3)",
  () => {
    it("passes what the profile would render", () => {
      expect(testProfileRefusal(identity, ["bun run verify"], plan)).toEqual(
        Option.none(),
      )
    })

    it(
      "refuses an unplain writable real path, a refused test command and a " +
        "check command, as the profile would",
      () => {
        const spaced = "/Users/o/.cache/b u n"
        expect(
          testProfileRefusal(identity, [], {
            ...plan,
            writablePaths: [spaced],
          }),
        ).toEqual(Option.some(new ProfilePathUnsafe({ path: spaced })))
        expect(
          claudeTestSettings(identity, [], {
            ...tests,
            writablePaths: [spaced],
          }),
        ).toEqual(Result.fail(new ProfilePathUnsafe({ path: spaced })))
        expect(
          testProfileRefusal(identity, [], {
            ...plan,
            testCommands: [{ ...unit, command: ["curl"] }],
          }),
        ).toEqual(
          Option.some(
            new TestCommandRefused({
              reason: 'the test command at index 0 ("unit") runs curl',
            }),
          ),
        )
        expect(testProfileRefusal(identity, ["git commit"], plan)).toEqual(
          Option.some(new CheckCommandRefused({ command: "git commit" })),
        )
      },
    )

    it("refuses a writable path in the state directory", () => {
      expect(
        testProfileRefusal(identity, [], {
          ...plan,
          writablePaths: [`${stateDir}/c`],
        }),
      ).toEqual(Option.some(new ProfilePathUnsafe({ path: `${stateDir}/c` })))
    })

    it("refuses a check command first, as the template does", () => {
      expect(claudeTestSettings(identity, ["git commit"], tests)).toEqual(
        Result.fail(new CheckCommandRefused({ command: "git commit" })),
      )
    })
  },
)
