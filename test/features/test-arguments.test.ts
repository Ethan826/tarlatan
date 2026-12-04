// `tl-test`'s checks on text (design step 1; D1, F1, A12; dogfood-10
// rulings 3, 10 and 11). Each fact has a nearby input that must pass, so a
// check that refuses everything fails here too.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  type TestCommandSpec,
  TestRefusalReasons,
} from "../../src/domain/test-runs.ts"
import {
  checkEntryArguments,
  checkTestArguments,
  clientScratchRole,
  commandEnvironment,
  compileTestPatterns,
  isPlainTestPath,
  testFileRefusal,
  uncompilablePattern,
} from "../../src/features/test-arguments.ts"

const spec = (overrides: Partial<TestCommandSpec> = {}): TestCommandSpec => ({
  name: "unit",
  command: ["bun", "--bun", "vitest", "run"],
  files: ["test/**/*.test.ts"],
  env: {},
  timeLimitSeconds: 60,
  maxFiles: 3,
  ...overrides,
})

/** The refusal's reason and argument, or "accepted". */
const reasonOf = (
  result: Result.Result<
    unknown,
    { readonly reason: string; readonly argument: string }
  >,
) =>
  Result.match(result, {
    onSuccess: () => "accepted",
    onFailure: (refused) => `${refused.reason} ${refused.argument}`,
  })

describe("the name and the count of files", () => {
  it("refuses an unknown name with the name", () => {
    expect(
      reasonOf(checkTestArguments([spec()], "other", ["test/a.test.ts"])),
    ).toBe(`${TestRefusalReasons.UnknownCommand} other`)
  })

  it("refuses no files", () => {
    expect(reasonOf(checkTestArguments([spec()], "unit", []))).toBe(
      `${TestRefusalReasons.NoFiles} `,
    )
  })

  it("refuses one file more than maxFiles, naming the first beyond", () => {
    const files = [
      "test/a.test.ts",
      "test/b.test.ts",
      "test/c.test.ts",
      "test/d.test.ts",
    ]
    expect(reasonOf(checkTestArguments([spec()], "unit", files))).toBe(
      `${TestRefusalReasons.TooManyFiles} test/d.test.ts`,
    )
  })

  it("accepts exactly maxFiles files, in order", () => {
    const files = ["test/a.test.ts", "test/b.test.ts", "test/c.test.ts"]
    const result = checkTestArguments([spec()], "unit", files)
    expect(Result.isSuccess(result) && result.success.files).toEqual(files)
  })
})

describe("plain paths (D1)", () => {
  it.each([
    "a/../b",
    "./a",
    "a//b",
    "a/",
    "/a",
    "a b",
    "aé.test.ts",
    "",
    ".",
    "a/./b",
    "a\\b",
  ])("refuses %j as not plain", (path) => {
    expect(isPlainTestPath(path)).toBe(false)
    expect(
      reasonOf(checkTestArguments([spec({ files: ["**"] })], "unit", [path])),
    ).toBe(`${TestRefusalReasons.NotPlainPath} ${path}`)
  })

  it.each(["a.b.test.ts", "d-e.test.ts", "test/a_b/C9.test.ts", ".hidden"])(
    "accepts %j as plain",
    (path) => {
      expect(isPlainTestPath(path)).toBe(true)
    },
  )
})

describe("a leading dash (F1)", () => {
  const topLevel = spec({ files: ["*.test.mjs"] })

  it("refuses --import=x.test.mjs against *.test.mjs as leading-dash, before the plain-path check", () => {
    expect(
      reasonOf(checkTestArguments([topLevel], "unit", ["--import=x.test.mjs"])),
    ).toBe(`${TestRefusalReasons.LeadingDash} --import=x.test.mjs`)
  })

  it("refuses -x.test.mjs, which is plain, as leading-dash", () => {
    expect(
      reasonOf(checkTestArguments([topLevel], "unit", ["-x.test.mjs"])),
    ).toBe(`${TestRefusalReasons.LeadingDash} -x.test.mjs`)
  })

  it("accepts test/-x.test.ts, whose dash begins a later component", () => {
    expect(
      reasonOf(checkTestArguments([spec()], "unit", ["test/-x.test.ts"])),
    ).toBe("accepted")
  })
})

describe("pattern matching with picomatch (A12)", () => {
  const matcher = compileTestPatterns(["test/**/*.test.ts"])

  it("does not match a dot-directory under **", () => {
    expect(matcher("test/.hidden/a.test.ts")).toBe(false)
    expect(
      reasonOf(
        checkTestArguments([spec()], "unit", ["test/.hidden/a.test.ts"]),
      ),
    ).toBe(`${TestRefusalReasons.NoPatternMatch} test/.hidden/a.test.ts`)
  })

  it.each(["test/a/b/c/d.test.ts", "test/a.test.ts"])("matches %s", (path) => {
    expect(matcher(path)).toBe(true)
    expect(Option.isNone(testFileRefusal(matcher, path))).toBe(true)
  })

  it("is case-sensitive and does not expand braces", () => {
    expect(matcher("Test/a.test.ts")).toBe(false)
    expect(compileTestPatterns(["{a,b}.ts"])("a.ts")).toBe(false)
  })

  it("matches nothing with no patterns", () => {
    expect(compileTestPatterns([])("a")).toBe(false)
  })
})

describe("the entry's words (C8, D3)", () => {
  it("reads the launch path, the name and the files", () => {
    const entry = checkEntryArguments(["/l.json", "unit", "a", "b"])
    expect(Result.isSuccess(entry) && entry.success).toEqual({
      launchPath: "/l.json",
      name: "unit",
      files: ["a", "b"],
    })
  })

  it.each([
    [["/l.json", "unit", "--import=x.test.mjs"], "--import=x.test.mjs"],
    [["/l.json", "--config", "x"], "--config"],
    [["/l.json", "unit", "a", "-x"], "-x"],
  ])("refuses %j as extra-flag", (words, flag) => {
    expect(reasonOf(checkEntryArguments(words))).toBe(
      `${TestRefusalReasons.ExtraFlag} ${flag}`,
    )
  })

  it("accepts a launch path beginning with a dash, which only the launcher writes", () => {
    expect(Result.isSuccess(checkEntryArguments(["-l.json", "unit"]))).toBe(
      true,
    )
  })

  it.each([[[]], [["/l.json"]]])("refuses %j as no-arguments", (words) => {
    expect(reasonOf(checkEntryArguments(words))).toBe(
      `${TestRefusalReasons.NoArguments} `,
    )
  })
})

describe("the command's environment (ruling 11)", () => {
  const parent = {
    PATH: "/usr/bin:/bin",
    HOME: "/Users/someone",
    HTTPS_PROXY: "http://localhost:3128",
    NODE_OPTIONS: "--import=/x.mjs",
    NODE_USE_ENV_PROXY: "1",
    BUN_INSTALL: "/b",
    TMPDIR: "/elsewhere",
  }

  it("keeps PATH, HOME and the proxy, drops NODE_* and BUN_*, adds env, and names the run's directory", () => {
    expect(commandEnvironment(parent, { FREEZE: "1" }, "/t/run")).toEqual({
      PATH: "/usr/bin:/bin",
      HOME: "/Users/someone",
      HTTPS_PROXY: "http://localhost:3128",
      FREEZE: "1",
      TMPDIR: "/t/run",
      TMP: "/t/run",
      TEMP: "/t/run",
    })
  })

  it("lets the launch's env set a Node switch the parent's could not", () => {
    expect(commandEnvironment({}, { NODE_USE_ENV_PROXY: "1" }, "/r")).toEqual({
      NODE_USE_ENV_PROXY: "1",
      TMPDIR: "/r",
      TMP: "/r",
      TEMP: "/r",
    })
  })
})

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

  it("names the command of a pattern one character past picomatch's limit", () => {
    const found = uncompilablePattern([
      spec(),
      spec({ name: "long", files: ["t/*.test.ts", tooLong] }),
    ])
    expect(Option.isSome(found)).toBe(true)
    expect(Option.getOrElse(found, () => "")).toMatch(
      /^a file pattern of long cannot be compiled \(.+\)$/,
    )
  })

  it("accepts a pattern of exactly picomatch's limit, and ordinary patterns", () => {
    expect(
      uncompilablePattern([spec(), spec({ name: "long", files: [longest] })]),
    ).toEqual(Option.none())
  })

  it("keeps the checks total: an uncompilable pattern matches nothing instead of throwing", () => {
    expect(
      reasonOf(
        checkTestArguments([spec({ files: [tooLong] })], "unit", ["a.test.ts"]),
      ),
    ).toBe(`${TestRefusalReasons.NoPatternMatch} a.test.ts`)
    expect(compileTestPatterns([tooLong, "*.test.ts"])("a.test.ts")).toBe(true)
  })
})
