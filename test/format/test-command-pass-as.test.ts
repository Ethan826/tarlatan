// Dogfood-36 ruling 1: a `testCommands` entry's optional `passAs`. Absent
// or `"files"`, the command decodes to the files form; `"package"`, to the
// package form. Any other value, or one that is not a string, refuses the
// configuration with `ConfigUndecodable`, the reason naming
// `testCommands[i].passAs` and the value, not the shape decoder's generic
// "is malformed" message, which 0.3.5 gives for an unknown key. A
// configuration with no `passAs` decodes to 0.3.5's commands plus the files
// form. Counterexamples: an unknown value accepted or silently defaulted; a
// reason that 0.3.5's excess-key error would also give.
//
// New behavior, no base stub: at the base `passAs` is an unknown key, so
// `"files"` and `"package"` are refused and each refusal's reason lacks
// the field's name; the absent case fails on the missing `passAs`.
import { describe, expect, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { ConfigUndecodable } from "../../src/format/tarlatan-config.ts"
import { decodedCommands, entry } from "./test-commands-fixtures.ts"

/** The forms of the decoded commands, or the refusal's reason. */
const formsOf = (testCommands: unknown) =>
  Result.match(decodedCommands(testCommands), {
    onSuccess: (commands) => commands.map((command) => command.passAs),
    onFailure: (failure) => failure.reason,
  })

/** The refusal of `testCommands`, or the test fails. */
const refusalOf = (testCommands: unknown) =>
  Result.match(decodedCommands(testCommands), {
    onSuccess: () => expect.unreachable("the list decodes"),
    onFailure: (failure) => failure,
  })

describe("a test command's passAs (dogfood-36 ruling 1)", () => {
  it("decodes absent and files to the files form, package to its own", () => {
    expect(
      formsOf([
        entry({ name: "a" }),
        entry({ name: "b", passAs: "files" }),
        entry({ name: "c", passAs: "package" }),
      ]),
    ).toEqual([
      TestArgumentForms.Files,
      TestArgumentForms.Files,
      TestArgumentForms.Package,
    ])
  })

  it.each([["dir"], [""], ["Package"], [1], [null], [true], [["package"]]])(
    "refuses %j in the second entry, naming testCommands[1].passAs and it",
    (value) => {
      const refused = refusalOf([
        entry(),
        entry({ name: "unit-b", passAs: value }),
      ])
      expect(Schema.is(ConfigUndecodable)(refused)).toBe(true)
      expect(refused.reason).toContain("testCommands[1].passAs")
      expect(refused.reason).toContain(JSON.stringify(value))
      expect(refused.reason).toContain('"files" or "package"')
      expect(refused.reason).not.toContain("is malformed")
      expect(refused.reason).not.toContain("testCommands[0]")
    },
  )

  it("refuses an unknown value even when every other field is valid", () => {
    expect(formsOf([entry({ passAs: "dir" })])).toContain(
      "testCommands[0].passAs",
    )
  })

  it("decodes a list without passAs as 0.3.5 did, plus the files form", () => {
    const commands = [entry(), entry({ name: "b", maxFiles: 2 })]
    expect(decodedCommands(commands)).toEqual(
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
        {
          name: "b",
          command: ["bun", "--bun", "vitest", "run"],
          files: ["test/**/*.test.ts"],
          env: {},
          timeLimitSeconds: 120,
          maxFiles: 2,
          passAs: TestArgumentForms.Files,
          writablePaths: [],
        },
      ]),
    )
  })

  it("keeps the example's check as it was in the package form", () => {
    const go = entry({
      name: "go",
      command: ["go", "test"],
      files: ["app/**/*_test.go"],
      passAs: "package",
    })
    expect(formsOf([{ ...go, example: "app/a/a_test.go" }])).toEqual([
      TestArgumentForms.Package,
    ])
    expect(formsOf([{ ...go, example: "./app/a" }])).toContain(
      "testCommands[0].example",
    )
  })
})
