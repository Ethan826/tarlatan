// Dogfood-36 rulings 3 and 5a, through `tl-test` on the real holder with a
// stub runner that writes a start marker and prints its arguments: a
// package-form command refuses every file that fails an existing check
// with the same lines and exit code as a files-form command, and the
// runner does not start. Competing failures keep today's precedence: the
// text checks of every file come before any disk check, so an earlier link
// loses to a later unmatched file, and a valid file does not cover an
// invalid sibling in its directory. `maxFiles` counts the files named, not
// the directories. In package form a file under `app/.../` is refused
// `package-pattern` after the existing checks; in files form it runs. The
// `outside-worktree` check of each file is Runtime's, unchanged, and its
// oracle (test/runtime/test-paths-oracle.test.ts) still covers it. As every
// run of this harness, these come back DID NOT START inside the agent's
// sandbox; the owner's check runs them. Counterexamples: a mapped directory
// checked in place of the file; `maxFiles` counting directories; the
// wildcard passed to the runner.
//
// The same-result cases are regression guards that need the base stub of
// `passAs` (at the base the field is ignored, so both runs are files-form
// runs and agree); the `maxFiles` and wildcard cases are new behavior and
// fail at the base, where the package-form run passes the files.
import { describe, expect, it } from "@effect/vitest"
import {
  TestArgumentForms,
  TestRefusalReasons,
} from "../../src/domain/test-runs.ts"
import { testMillis } from "./tl-test-fixtures.ts"
import { argvLine, shownIn } from "./tl-test-package-fixtures.ts"

/** The refusal line for `unit`. */
const refusedLine = (reason: string, argument: string) =>
  `tl-test unit: REFUSED: ${reason}: ${argument}`

/** Each refused input, with the last line both forms must print. */
const refusedInputs: ReadonlyArray<
  readonly [string, ReadonlyArray<string>, string]
> = [
  [
    "no pattern match",
    ["unit", "u/a_test.mjs"],
    refusedLine(TestRefusalReasons.NoPatternMatch, "u/a_test.mjs"),
  ],
  [
    "a path that is not plain",
    ["unit", "t//a_test.mjs"],
    refusedLine(TestRefusalReasons.NotPlainPath, "t//a_test.mjs"),
  ],
  [
    "a link on the path",
    ["unit", "t/l_test.mjs"],
    refusedLine(TestRefusalReasons.LinkOnPath, "t/l_test.mjs"),
  ],
  [
    "a directory, not a regular file",
    ["unit", "t/d_test.mjs"],
    refusedLine(TestRefusalReasons.NotRegularFile, "t/d_test.mjs"),
  ],
  [
    "an unknown command",
    ["other", "t/a_test.mjs"],
    `tl-test other: REFUSED: ${TestRefusalReasons.UnknownCommand}: other`,
  ],
  [
    "no files",
    ["unit"],
    `tl-test unit: REFUSED: ${TestRefusalReasons.NoFiles}`,
  ],
  ["no arguments", [], `tl-test: REFUSED: ${TestRefusalReasons.NoArguments}`],
  [
    "a flag after a file",
    ["unit", "t/a_test.mjs", "-run=x"],
    `tl-test: REFUSED: ${TestRefusalReasons.ExtraFlag}: -run=x`,
  ],
  [
    "an earlier link before a later unmatched file",
    ["unit", "t/l_test.mjs", "u/a_test.mjs"],
    refusedLine(TestRefusalReasons.NoPatternMatch, "u/a_test.mjs"),
  ],
  [
    "a valid file, then a link beside it",
    ["unit", "t/a_test.mjs", "t/l_test.mjs"],
    refusedLine(TestRefusalReasons.LinkOnPath, "t/l_test.mjs"),
  ],
  [
    "a valid file, then a directory beside it",
    ["unit", "t/a_test.mjs", "t/d_test.mjs"],
    refusedLine(TestRefusalReasons.NotRegularFile, "t/d_test.mjs"),
  ],
  [
    "a missing file beside a valid one",
    ["unit", "t/a_test.mjs", "t/z_test.mjs"],
    refusedLine(TestRefusalReasons.NotRegularFile, "t/z_test.mjs"),
  ],
]

describe("the existing checks, first, in the package form (ruling 3)", () => {
  it.each(refusedInputs)(
    "refuses %s as the files form does, starting no runner",
    (_, args, last) => {
      const files = shownIn(TestArgumentForms.Files, args)
      const packaged = shownIn(TestArgumentForms.Package, args)
      expect(packaged).toEqual(files)
      expect(packaged.status).toBe(4)
      expect(packaged.started).toBe(false)
      expect(packaged.lines.at(-1)).toBe(last)
    },
    testMillis,
  )

  it(
    "runs exactly maxFiles files named under one directory, and refuses " +
      "one more",
    () => {
      const limit = { maxFiles: 2 }
      const exactly = shownIn(
        TestArgumentForms.Package,
        ["unit", "t/a_test.mjs", "t/a_test.mjs"],
        limit,
      )
      expect(exactly.status).toBe(0)
      expect(exactly.lines[0]).toBe(argvLine(["./t"]))
      const beyond = shownIn(
        TestArgumentForms.Package,
        ["unit", "t/a_test.mjs", "t/b_test.mjs", "t/a_test.mjs"],
        limit,
      )
      expect(beyond.lines).toEqual([
        refusedLine(TestRefusalReasons.TooManyFiles, "t/a_test.mjs"),
      ])
      expect(beyond.status).toBe(4)
      expect(beyond.started).toBe(false)
    },
    testMillis,
  )
})

describe("a wildcard directory (ruling 5a)", () => {
  it(
    "refuses a file under app/.../ as package-pattern in the package form",
    () => {
      const run = shownIn(TestArgumentForms.Package, [
        "unit",
        "t/a_test.mjs",
        "app/.../x_test.mjs",
      ])
      expect(run.lines).toEqual([
        refusedLine(TestRefusalReasons.PackagePattern, "app/.../x_test.mjs"),
      ])
      expect(run.status).toBe(4)
      expect(run.started).toBe(false)
    },
    testMillis,
  )

  it(
    "gives an existing check's refusal first, for a link after the wildcard",
    () => {
      const run = shownIn(TestArgumentForms.Package, [
        "unit",
        "app/.../x_test.mjs",
        "t/l_test.mjs",
      ])
      expect(run.lines).toEqual([
        refusedLine(TestRefusalReasons.LinkOnPath, "t/l_test.mjs"),
      ])
      expect(run.started).toBe(false)
    },
    testMillis,
  )

  it(
    "runs the same file in the files form",
    () => {
      const run = shownIn(TestArgumentForms.Files, [
        "unit",
        "app/.../x_test.mjs",
      ])
      expect(run.lines[0]).toBe(argvLine(["app/.../x_test.mjs"]))
      expect(run.lines.at(-1)).toMatch(/^tl-test unit: PASSED in \d+\.\ds$/)
      expect(run.status).toBe(0)
      expect(run.started).toBe(true)
    },
    testMillis,
  )
})
