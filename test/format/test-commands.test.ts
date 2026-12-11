// The `testCommands` field of the configuration (dogfood-11 ruling 1;
// design "Configuration"): every malformed entry refuses the whole list
// with a reason that names the entry by index and name, and one valid
// entry of each shape decodes with its defaults filled in.
import { describe, expect, it } from "@effect/vitest"
import { Formatter, Result } from "effect"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { entry, decodedCommands, reasonFor } from "./test-commands-fixtures.ts"

/** Requires that a list holding a good entry, then `bad`, is refused naming
 * index 1 and `bad`'s name. */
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
          passAs: TestArgumentForms.Files,
          writablePaths: [],
        },
      ]),
    )
  })

  it(
    "accepts one valid entry of each shape, NODE_USE_ENV_PROXY=1 and " +
      "maxFiles 1",
    () => {
      const full = entry({
        name: "e2e-2",
        command: ["/usr/local/bin/node", "--test"],
        files: ["t/*.test.mjs", "test/a/[ab].test.mjs", "x?.mjs"],
        env: {
          NODE_USE_ENV_PROXY: "1",
          FREEZE: "1",
          MODE: "a/b:c=d@e+f-g.h_i",
        },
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
            passAs: TestArgumentForms.Files,
            writablePaths: [],
          },
          { ...full, passAs: TestArgumentForms.Files },
        ]),
      )
    },
  )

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
        `the test command at index 1 ("unit-b") has the file pattern ` +
          `${Formatter.formatJson(pattern)}, which ${why}`,
      )
    },
  )

  it(
    "accepts ./test/*.ts, whose effective pattern begins with a plain name " +
      "(correction 4, F3)",
    () => {
      expect(decodedCommands([entry({ files: ["./test/*.ts"] })])).toEqual(
        Result.succeed([
          {
            ...entry({ files: ["./test/*.ts"] }),
            env: {},
            maxFiles: 50,
            passAs: TestArgumentForms.Files,
            writablePaths: [],
          },
        ]),
      )
    },
  )

  // Correction 4, F4: on a case-insensitive volume /usr/bin/GIT is git.
  it.each([["/usr/bin/GIT"], ["Git"], ["CURL"], ["/usr/bin/Env"]])(
    "refuses the program %s in any letter case (correction 4, F4)",
    (program) => {
      const reason = reasonFor([
        entry(),
        entry({ name: "unit-b", command: [program, "x"] }),
      ])
      expect(reason).toContain(
        `the test command at index 1 ("unit-b") runs ` +
          (program.split("/").at(-1) ?? program),
      )
    },
  )

  it(
    "accepts a program whose name only contains git, as gitleaks " +
      "(correction 4, F4)",
    () => {
      expect(
        Result.isSuccess(
          decodedCommands([
            entry({ command: ["/usr/local/bin/gitleaks", "x"] }),
          ]),
        ),
      ).toBe(true)
    },
  )
})
