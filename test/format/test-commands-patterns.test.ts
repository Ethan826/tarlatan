// `testCommands` programs and patterns: a program with a trailing slash or dot
// is refused, a character class is accepted, extended globs and an uncompilable
// range are refused, and a bad entry or unknown key refuses the list, named.
// Split from test-commands.test.ts; its full header is in
// test-commands.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Formatter, Option, Result } from "effect"
import picomatch from "picomatch"
import { testPatternOptions } from "../../src/domain/test-commands.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { testCommandsRefusal } from "../../src/format/test-commands.ts"
import { entry, decodedCommands, reasonFor } from "./test-commands-fixtures.ts"

describe("testCommands in the configuration (dogfood-11 ruling 1)", () => {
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
      const draft = {
        ...entry(),
        env: {},
        maxFiles: 50,
        passAs: TestArgumentForms.Files,
        writablePaths: [],
      }
      expect(testCommandsRefusal([{ ...draft, command: [program] }])).toEqual(
        Option.some(`the test command at index 0 ("unit") runs ${name}`),
      )
    },
  )

  // Correction 5, F5: a character class with a character outside the old
  // allowlist meets every rule of ruling 1 and compiles; it was refused.
  it(
    "accepts test/[a+].ts, which compiles with the shared options and " +
      "matches test/a.ts (correction 5, F5)",
    () => {
      expect(decodedCommands([entry({ files: ["test/[a+].ts"] })])).toEqual(
        Result.succeed([
          {
            ...entry({ files: ["test/[a+].ts"] }),
            env: {},
            maxFiles: 50,
            passAs: TestArgumentForms.Files,
            writablePaths: [],
          },
        ]),
      )
      expect(picomatch("test/[a+].ts", testPatternOptions)("test/a.ts")).toBe(
        true,
      )
    },
  )

  it.each([
    ["test/+(a).ts"],
    ["test/*(a).ts"],
    ["test/?(a).ts"],
    ["test/@(a).ts"],
  ])("still refuses the extended glob %s (correction 5, F5)", (pattern) => {
    expect(
      reasonFor([entry(), entry({ name: "unit-b", files: [pattern] })]),
    ).toContain(
      `the test command at index 1 ("unit-b") has the file pattern ` +
        `${Formatter.formatJson(pattern)}, which holds an extended glob`,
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
      `the test command at index 1 (${Formatter.formatJson(name)}) is ` +
        `malformed: `,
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
    const draft = {
      ...entry(),
      env: {},
      maxFiles: 50,
      passAs: TestArgumentForms.Files,
      writablePaths: [],
    }
    expect(testCommandsRefusal([draft])).toEqual(Option.none())
    expect(testCommandsRefusal([{ ...draft, command: ["git"] }])).toEqual(
      Option.some('the test command at index 0 ("unit") runs git'),
    )
  })

  it(
    "refuses a pattern picomatch would silently compile to one that never " +
      "matches (review finding F5)",
    () => {
      expect(reasonFor([entry({ files: ["t/[z-a].ts"] })])).toContain(
        'the test command at index 0 ("unit") has the file pattern ' +
          '"t/[z-a].ts", which cannot be compiled',
      )
      const draft = {
        ...entry(),
        env: {},
        maxFiles: 50,
        passAs: TestArgumentForms.Files,
        writablePaths: [],
      }
      expect(
        testCommandsRefusal([{ ...draft, files: ["t/[z-a].ts"] }]),
      ).toEqual(
        Option.some(
          'the test command at index 0 ("unit") has the file pattern ' +
            '"t/[z-a].ts", which cannot be compiled',
        ),
      )
      expect(decodedCommands([entry({ files: ["t/[a-z].ts"] })])).toEqual(
        Result.succeed([
          {
            ...entry({ files: ["t/[a-z].ts"] }),
            env: {},
            maxFiles: 50,
            passAs: TestArgumentForms.Files,
            writablePaths: [],
          },
        ]),
      )
    },
  )
})
