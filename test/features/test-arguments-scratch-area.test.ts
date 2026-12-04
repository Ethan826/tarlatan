// Test arguments and the client's scratch area: paths elsewhere pass, the
// scratch area is refused, and a pattern picomatch cannot compile is refused.
import { describe, it, expect } from "@effect/vitest"
import {
  uncompilablePattern,
  checkTestArguments,
  compileTestPatterns,
} from "../../src/features/test-arguments.ts"
import { clientScratchRole } from "../../src/features/test-environment.ts"
import { Option } from "effect"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import { reasonOf, spec } from "./test-arguments-fixtures.ts"

describe("the client's scratch area (ruling 10)", () => {
  const elsewhere = {
    "the launch file": "/Users/someone/state/launch.json",
    "the temporary directory": "/Users/someone/scratch/t",
    "the worktree": "/Users/someone/w",
    "tl-test's script": "/Users/someone/release/src/facade/tl-test.ts",
  }

  it.each(Object.keys(elsewhere))(
    "refuses %s under /private/tmp/claude-501/",
    (role) => {
      expect(
        clientScratchRole({
          ...elsewhere,
          [role]: "/private/tmp/claude-501/x",
        }),
      ).toEqual(Option.some(role))
    },
  )

  it("accepts paths elsewhere, /private/tmp/claudex/ among them", () => {
    expect(clientScratchRole(elsewhere)).toEqual(Option.none())
    expect(
      clientScratchRole({
        ...elsewhere,
        "the worktree": "/private/tmp/claudex/w",
      }),
    ).toEqual(Option.none())
  })

  // Owner's ruling R1 (correction 3, F1): a case-insensitive volume names
  // the same area in any case; a prefix test with case kept passes these.
  it.each([
    "/private/TMP/claude-501/x",
    "/PRIVATE/tmp/Claude-501/x",
    "/Private/Tmp/CLAUDE-501/x",
  ])("refuses %s, the client's area in another case", (path) => {
    expect(clientScratchRole({ ...elsewhere, "the worktree": path })).toEqual(
      Option.some("the worktree"),
    )
  })
})

describe("a pattern picomatch cannot compile (F3 of correction 2)", () => {
  /** picomatch's longest pattern, 65,536 characters, and one character more. */
  const longest = "a".repeat(65536)
  const tooLong = "a".repeat(65537)

  it(
    "names the command of a pattern one " + "character past picomatch's limit",
    () => {
      const found = uncompilablePattern([
        spec(),
        spec({ name: "long", files: ["t/*.test.ts", tooLong] }),
      ])
      expect(Option.isSome(found)).toBe(true)
      expect(Option.getOrElse(found, () => "")).toMatch(
        /^a file pattern of long cannot be compiled \(.+\)$/,
      )
    },
  )

  it(
    "accepts a pattern of exactly picomatch's limit, and ordinary " +
      "patterns",
    () => {
      expect(
        uncompilablePattern([spec(), spec({ name: "long", files: [longest] })]),
      ).toEqual(Option.none())
    },
  )

  it(
    "keeps the checks total: an uncompilable pattern matches nothing " +
      "instead of throwing",
    () => {
      expect(
        reasonOf(
          checkTestArguments([spec({ files: [tooLong] })], "unit", [
            "a.test.ts",
          ]),
        ),
      ).toBe(`${TestRefusalReasons.NoPatternMatch} a.test.ts`)
      expect(compileTestPatterns([tooLong, "*.test.ts"])("a.test.ts")).toBe(
        true,
      )
    },
  )
})
