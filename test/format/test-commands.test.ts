// The `testCommands` field of the configuration (dogfood-11 ruling 1;
// design "Configuration"): every malformed entry refuses the whole list
// with a reason that names the entry by index and name, and one valid
// entry of each shape decodes with its defaults filled in.
import { describe, expect, it } from "@effect/vitest"
import { Formatter, Option, Result } from "effect"
import picomatch from "picomatch"
import { Clients } from "../../src/domain/clients.ts"
import { testPatternOptions } from "../../src/domain/test-commands.ts"
import { decodeTarlatanConfig } from "../../src/format/tarlatan-config.ts"
import { testCommandsRefusal } from "../../src/format/test-commands.ts"

const pins = {
  [Clients.Claude]: "2.1.331 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}

const file = (testCommands?: unknown) => ({
  projectId: "tarlatan",
  stateDir: "/state",
  ownerCheckout: "/owner",
  supervisor: { path: "/state/worktree", name: "assisted" },
  attributeAllowance: { rootLines: [] },
  pins,
  ...(testCommands === undefined ? {} : { testCommands }),
})

/** A valid entry, with `overrides` replacing its fields. */
const entry = (overrides: Record<string, unknown> = {}) => ({
  name: "unit",
  command: ["bun", "--bun", "vitest", "run"],
  files: ["test/**/*.test.ts"],
  timeLimitSeconds: 120,
  ...overrides,
})

const decodedCommands = (testCommands: unknown) =>
  Result.map(
    decodeTarlatanConfig(JSON.stringify(file(testCommands))),
    (config) => config.testCommands,
  )

/** The reason decoding gives; the test fails when the list decodes. */
const reasonFor = (testCommands: unknown): string =>
  Result.match(decodeTarlatanConfig(JSON.stringify(file(testCommands))), {
    onSuccess: () =>
      expect.unreachable(`${Formatter.formatJson(testCommands)} decodes`),
    onFailure: (failure) => failure.reason,
  })

/** Requires that a list holding a good entry, then `bad`, is refused naming index 1 and `bad`'s name. */
const refusesSecond = (bad: Record<string, unknown>) => {
  const name = typeof bad.name === "string" ? bad.name : "unit-b"
  const reason = reasonFor([entry(), entry({ name: "unit-b", ...bad })])
  expect(reason).toContain(
    `the test command at index 1 (${Formatter.formatJson(name)}) `,
  )
}

describe("testCommands in the configuration (dogfood-11 ruling 1)", () => {
  it("decodes an absent key to an empty list", () => {
    expect(decodedCommands(undefined)).toEqual(Result.succeed([]))
  })

  it("decodes one entry with every default filled in", () => {
    expect(decodedCommands([entry()])).toEqual(
      Result.succeed([
        {
          name: "unit",
          command: ["bun", "--bun", "vitest", "run"],
          files: ["test/**/*.test.ts"],
          env: {},
          timeLimitSeconds: 120,
          maxFiles: 50,
          writablePaths: [],
        },
      ]),
    )
  })

  it("accepts one valid entry of each shape, NODE_USE_ENV_PROXY=1 and maxFiles 1", () => {
    const full = entry({
      name: "e2e-2",
      command: ["/usr/local/bin/node", "--test"],
      files: ["t/*.test.mjs", "test/a/[ab].test.mjs", "x?.mjs"],
      env: { NODE_USE_ENV_PROXY: "1", FREEZE: "1", MODE: "a/b:c=d@e+f-g.h_i" },
      timeLimitSeconds: 540,
      maxFiles: 1,
      writablePaths: ["/Users/o/.cache/bun", "/Users/o/Library/Caches/x"],
    })
    expect(decodedCommands([entry({ timeLimitSeconds: 1 }), full])).toEqual(
      Result.succeed([
        {
          ...entry({ timeLimitSeconds: 1 }),
          env: {},
          maxFiles: 50,
          writablePaths: [],
        },
        { ...full },
      ]),
    )
  })

  it("refuses a name listed twice, naming it", () => {
    expect(reasonFor([entry(), entry({ files: ["t/*.ts"] })])).toContain(
      'the test command "unit" is listed twice',
    )
  })

  it.each([
    ["a name with a capital", { name: "Unit" }],
    ["a name starting with a digit", { name: "1unit" }],
    ["an element with a space", { command: ["bun run", "x"] }],
    ["an empty command", { command: [] }],
    ["an empty element", { command: ["bun", ""] }],
    ["the program git", { command: ["git", "status"] }],
    ["the program /usr/bin/git", { command: ["/usr/bin/git"] }],
    ["the program env", { command: ["env", "node"] }],
    ["the program curl", { command: ["curl", "x"] }],
    ["an element holding ;", { command: ["bun", "a;b"] }],
    ["env setting TMPDIR", { env: { TMPDIR: "/x" } }],
    ["env setting HOME", { env: { HOME: "/x" } }],
    ["env setting PATH", { env: { PATH: "/x" } }],
    ["env setting https_proxy", { env: { https_proxy: "http://x" } }],
    ["env setting no_proxy", { env: { no_proxy: "x" } }],
    ["env setting NODE_OPTIONS", { env: { NODE_OPTIONS: "--import=x" } }],
    ["env setting BUN_X", { env: { BUN_X: "1" } }],
    [
      "env setting node_use_env_proxy in lower case",
      { env: { node_use_env_proxy: "1" } },
    ],
    ["env with a value holding a space", { env: { FREEZE: "a b" } }],
    ["timeLimitSeconds 0", { timeLimitSeconds: 0 }],
    ["timeLimitSeconds 541", { timeLimitSeconds: 541 }],
    ["timeLimitSeconds 1.5", { timeLimitSeconds: 1.5 }],
    ["maxFiles 0", { maxFiles: 0 }],
    ["maxFiles 1.5", { maxFiles: 1.5 }],
    ["empty files", { files: [] }],
    ["a pattern starting with -", { files: ["-x.test.ts"] }],
    ["a pattern starting with *", { files: ["*.test.mjs"] }],
    ["a pattern starting with /", { files: ["/test/a.ts"] }],
    ["a pattern holding {a,b}", { files: ["test/{a,b}.ts"] }],
    ["a pattern holding !", { files: ["test/!(a).ts"] }],
    ["a pattern holding ..", { files: ["test/../x.ts"] }],
    ["a pattern holding an extended glob", { files: ["test/@(a).ts"] }],
    ["a pattern holding the invalid range [z-a]", { files: ["t/[z-a].ts"] }],
    ["a relative writable path", { writablePaths: ["cache"] }],
    [
      "a writable path with ..",
      { writablePaths: ["/Users/o/.cache/../.claude"] },
    ],
  ])("refuses the whole list for %s, naming the entry", (_name, bad) => {
    refusesSecond(bad)
  })

  // Correction 4, F3: picomatch strips a leading ./ before matching, so
  // `./*` and `./-file` match `-file`. The start rules see the pattern as
  // picomatch matches it; the raw prefix check passed both.
  it.each([
    ["./*", "starts with a wildcard"],
    ["./-file", "starts with -"],
    ["././*.ts", "starts with a wildcard"],
    [".//x.ts", "is absolute"],
    ["./?x.ts", "starts with a wildcard"],
    ["./", "is empty"],
  ])(
    "refuses the pattern %j, judged as picomatch matches it (correction 4, F3)",
    (pattern, why) => {
      expect(
        reasonFor([entry(), entry({ name: "unit-b", files: [pattern] })]),
      ).toContain(
        `the test command at index 1 ("unit-b") has the file pattern ${Formatter.formatJson(pattern)}, which ${why}`,
      )
    },
  )

  it("accepts ./test/*.ts, whose effective pattern begins with a plain name (correction 4, F3)", () => {
    expect(decodedCommands([entry({ files: ["./test/*.ts"] })])).toEqual(
      Result.succeed([
        {
          ...entry({ files: ["./test/*.ts"] }),
          env: {},
          maxFiles: 50,
          writablePaths: [],
        },
      ]),
    )
  })

  // Correction 4, F4: on a case-insensitive volume /usr/bin/GIT is git.
  it.each([["/usr/bin/GIT"], ["Git"], ["CURL"], ["/usr/bin/Env"]])(
    "refuses the program %s in any letter case (correction 4, F4)",
    (program) => {
      const reason = reasonFor([
        entry(),
        entry({ name: "unit-b", command: [program, "x"] }),
      ])
      expect(reason).toContain(
        `the test command at index 1 ("unit-b") runs ${program.split("/").at(-1) ?? program}`,
      )
    },
  )

  it("accepts a program whose name only contains git, as gitleaks (correction 4, F4)", () => {
    expect(
      Result.isSuccess(
        decodedCommands([entry({ command: ["/usr/local/bin/gitleaks", "x"] })]),
      ),
    ).toBe(true)
  })

  // Correction 5, F4: the last segment of these is empty or `.`, so the
  // basename check saw no program name and the list decoded.
  it.each([
    ["/usr/bin/git/", "git"],
    ["CURL//", "CURL"],
    ["git/.", "git"],
    ["/usr/bin/env/./", "env"],
  ])(
    "refuses the program %s, whose basename is %s (correction 5, F4)",
    (program, name) => {
      const reason = reasonFor([
        entry(),
        entry({ name: "unit-b", command: [program, "x"] }),
      ])
      expect(reason).toContain(
        `the test command at index 1 ("unit-b") runs ${name}`,
      )
      const draft = { ...entry(), env: {}, maxFiles: 50, writablePaths: [] }
      expect(testCommandsRefusal([{ ...draft, command: [program] }])).toEqual(
        Option.some(`the test command at index 0 ("unit") runs ${name}`),
      )
    },
  )

  // Correction 5, F5: a character class with a character outside the old
  // allowlist meets every rule of ruling 1 and compiles; it was refused.
  it("accepts test/[a+].ts, which compiles with the shared options and matches test/a.ts (correction 5, F5)", () => {
    expect(decodedCommands([entry({ files: ["test/[a+].ts"] })])).toEqual(
      Result.succeed([
        {
          ...entry({ files: ["test/[a+].ts"] }),
          env: {},
          maxFiles: 50,
          writablePaths: [],
        },
      ]),
    )
    expect(picomatch("test/[a+].ts", testPatternOptions)("test/a.ts")).toBe(
      true,
    )
  })

  it.each([
    ["test/+(a).ts"],
    ["test/*(a).ts"],
    ["test/?(a).ts"],
    ["test/@(a).ts"],
  ])("still refuses the extended glob %s (correction 5, F5)", (pattern) => {
    expect(
      reasonFor([entry(), entry({ name: "unit-b", files: [pattern] })]),
    ).toContain(
      `the test command at index 1 ("unit-b") has the file pattern ${Formatter.formatJson(pattern)}, which holds an extended glob`,
    )
  })

  it("accepts nothing from a list with one good and one bad entry", () => {
    expect(
      Result.isFailure(
        decodedCommands([entry(), entry({ name: "two", timeLimitSeconds: 0 })]),
      ),
    ).toBe(true)
  })

  it("refuses an unknown key inside an entry", () => {
    expect(Result.isFailure(decodedCommands([entry({ grants: ["x"] })]))).toBe(
      true,
    )
  })

  // Correction 3, F6: a malformed shape names the entry as the semantic
  // rules do. Before, these were refused only as `Expected array` at a
  // path, with no name.
  it.each([
    [
      "a string command",
      { name: "lint-tests", command: "bun test" },
      "lint-tests",
      "command",
    ],
    [
      "a numeric file pattern",
      { name: "unit-b", files: [3] },
      "unit-b",
      "files",
    ],
    [
      "a string time limit",
      { name: "unit-b", timeLimitSeconds: "60" },
      "unit-b",
      "timeLimitSeconds",
    ],
    ["an unknown key", { name: "unit-b", grants: ["x"] }, "unit-b", "grants"],
  ])("refuses an entry with %s, naming it", (_shape, bad, name, field) => {
    const reason = reasonFor([entry(), entry(bad)])
    expect(reason).toContain(
      `the test command at index 1 (${Formatter.formatJson(name)}) is malformed: `,
    )
    expect(reason).toContain(field)
  })

  it.each([
    ["no name", { command: ["bun"], files: ["t/*.ts"], timeLimitSeconds: 60 }],
    [
      "a numeric name",
      { name: 7, command: ["bun"], files: ["t/*.ts"], timeLimitSeconds: 60 },
    ],
    ["not an object", "bun test"],
  ])("refuses an entry with %s by index alone", (_shape, bad) => {
    expect(reasonFor([entry(), bad])).toContain(
      "the test command at index 1 is malformed: ",
    )
  })

  it("is the same rule the profile's second guard applies", () => {
    const draft = { ...entry(), env: {}, maxFiles: 50, writablePaths: [] }
    expect(testCommandsRefusal([draft])).toEqual(Option.none())
    expect(testCommandsRefusal([{ ...draft, command: ["git"] }])).toEqual(
      Option.some('the test command at index 0 ("unit") runs git'),
    )
  })

  it("refuses a pattern picomatch would silently compile to one that never matches (review finding F5)", () => {
    expect(reasonFor([entry({ files: ["t/[z-a].ts"] })])).toContain(
      'the test command at index 0 ("unit") has the file pattern "t/[z-a].ts", which cannot be compiled',
    )
    const draft = { ...entry(), env: {}, maxFiles: 50, writablePaths: [] }
    expect(testCommandsRefusal([{ ...draft, files: ["t/[z-a].ts"] }])).toEqual(
      Option.some(
        'the test command at index 0 ("unit") has the file pattern "t/[z-a].ts", which cannot be compiled',
      ),
    )
    expect(decodedCommands([entry({ files: ["t/[a-z].ts"] })])).toEqual(
      Result.succeed([
        {
          ...entry({ files: ["t/[a-z].ts"] }),
          env: {},
          maxFiles: 50,
          writablePaths: [],
        },
      ]),
    )
  })
})
