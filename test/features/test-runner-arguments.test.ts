// Dogfood-36 rulings 4 and 5a: the runner's arguments for a run's checked
// files. The files form passes them unchanged; the package form passes each
// file's directory, `./<dir>`, or `.` at the worktree's root, once per
// directory in first-seen order. In package form a file whose directory
// holds `...` is refused `package-pattern`, naming the file; in file form
// it passes. Counterexamples: order sorted; duplicates kept; `a/b` without
// `./`; the root as `./` or `""`; the files passed for the package form;
// the wildcard passed to the runner, or refused in file form.
//
// New behavior, no base stub: the module does not exist at the base, so
// the file fails to import there.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import {
  TestArgumentForms,
  TestRefusalReasons,
  TestRefused,
  type TestArgumentForm,
} from "../../src/domain/test-runs.ts"
import {
  checkedRunnerArguments,
  runnerArguments,
} from "../../src/features/test-runner-arguments.ts"
import { reasonOf, spec } from "./test-arguments-fixtures.ts"

/** A run of `files` under a command passing them in `form`. */
const runOf = (form: TestArgumentForm, files: ReadonlyArray<string>) => ({
  spec: spec({ passAs: form }),
  files,
})

describe("the runner's arguments (dogfood-36 ruling 4)", () => {
  it.each([
    [["a/b/x_test.go"], ["./a/b"]],
    [["x_test.go"], ["."]],
    [
      ["a/x_test.go", "b/y_test.go", "a/z_test.go"],
      ["./a", "./b"],
    ],
    [
      ["b/y_test.go", "a/x_test.go"],
      ["./b", "./a"],
    ],
    [
      ["x_test.go", "a/x_test.go", "y_test.go"],
      [".", "./a"],
    ],
    [
      ["a/b/x_test.go", "a/y_test.go", "a/b/z_test.go"],
      ["./a/b", "./a"],
    ],
  ])("passes %j in the package form as %j", (files, expected) => {
    expect(runnerArguments(TestArgumentForms.Package, files)).toEqual(expected)
  })

  it("passes the files form's files unchanged, duplicates kept", () => {
    const files = ["b/y_test.go", "a/x_test.go", "b/y_test.go"]
    expect(runnerArguments(TestArgumentForms.Files, files)).toEqual(files)
  })
})

describe("a wildcard refused in the package form (ruling 5a)", () => {
  it.each([
    ["app/.../x_test.go"],
    ["app/v.../x_test.go"],
    [".../x_test.go"],
    ["a/b.../c/x_test.go"],
  ])("refuses %s as package-pattern, naming the file", (file) => {
    const run = runOf(TestArgumentForms.Package, ["app/ok_test.go", file])
    const result = checkedRunnerArguments(run)
    const expected = `${TestRefusalReasons.PackagePattern} ${file}`
    expect(reasonOf(result)).toBe(expected)
    const failure = Result.isFailure(result) ? result.failure : undefined
    expect(failure).toBeInstanceOf(TestRefused)
  })

  it("names the first such file", () => {
    const files = ["a/.../x_test.go", "b/.../y_test.go"]
    const run = runOf(TestArgumentForms.Package, files)
    expect(reasonOf(checkedRunnerArguments(run))).toBe(
      `${TestRefusalReasons.PackagePattern} a/.../x_test.go`,
    )
  })

  it("passes a file named with ... at the root, whose directory is .", () => {
    const run = runOf(TestArgumentForms.Package, ["x..._test.go"])
    expect(checkedRunnerArguments(run)).toEqual(Result.succeed(["."]))
  })

  it("passes the same files in the files form", () => {
    const files = ["app/.../x_test.go", "app/v.../x_test.go"]
    const run = runOf(TestArgumentForms.Files, files)
    expect(checkedRunnerArguments(run)).toEqual(Result.succeed(files))
  })

  it("gives the mapped directories when no directory holds ...", () => {
    const files = ["a/x_test.go", "a/y_test.go"]
    const run = runOf(TestArgumentForms.Package, files)
    expect(checkedRunnerArguments(run)).toEqual(Result.succeed(["./a"]))
  })
})
