// Dogfood-36 rulings 4 and 5, through `tl-test` on the real holder: the
// runner's argv is the command, then the mapped arguments. Each run is
// observed at both ends (correction F3): the request `tl-test` sends its
// holder, recorded by a module Node loads into `tl-test` ahead of its
// entry, must carry the command and the mapped arguments in full; and a
// stub runner prints, as one JSON line, the arguments it got after its own
// script, which `tl-test` shows as the tail before its result line, and
// which must equal the request's words after the command. `tl-test`
// prints and records no argv of its own. A package-form command given two
// files in one directory runs once with `./<dir>`; files in two
// directories run with both, first seen first; a files-form command runs
// with the files, as in 0.3.5. As every run of this harness, these come
// back DID NOT START inside the agent's sandbox; the owner's check runs
// them. Counterexamples: the files passed to a package-form command; the
// directories sorted; a holder that rewrites the argv it was sent; the
// shown argv differing from the run.
//
// The package-form cases are new behavior with the base stub of `passAs`
// (at the base the field is ignored and the files are passed, so they fail
// at the request's argv); the files-form case is a regression guard.
import { describe, expect, it } from "@effect/vitest"
import {
  TestArgumentForms,
  type TestArgumentForm,
} from "../../src/domain/test-runs.ts"
import { node } from "./tl-test-environment.ts"
import { testMillis } from "./tl-test-fixtures.ts"
import {
  argvLine,
  shownWithRequests,
  stubPath,
} from "./tl-test-package-fixtures.ts"

/** The result line of a passing run of `unit`. */
const passed = /^tl-test unit: PASSED in \d+\.\ds$/

/**
 * Runs `tl-test` with `args` in `form` and checks that it sent its holder
 * one request whose argv is the stub's command followed by `expected`, and
 * that the stub runner printed exactly the request's words after the
 * command, then the result line.
 */
const sentAndRun = (
  form: TestArgumentForm,
  args: ReadonlyArray<string>,
  expected: ReadonlyArray<string>,
) => {
  const run = shownWithRequests(form, args)
  expect(run.requests.map((request) => request.argv)).toEqual([
    [node.path, stubPath, ...expected],
  ])
  const sent = run.requests[0]?.argv.slice(2) ?? ["no request"]
  expect(run.lines).toHaveLength(2)
  expect(run.lines[0]).toBe(argvLine(sent))
  expect(run.lines[1]).toMatch(passed)
  expect(run.status).toBe(0)
  expect(run.started).toBe(true)
}

describe("the runner's argv (dogfood-36 rulings 4 and 5)", () => {
  it(
    "runs a package-form command once with ./<dir> for two files in one " +
      "directory",
    () => {
      sentAndRun(
        TestArgumentForms.Package,
        ["unit", "t/a_test.mjs", "t/b_test.mjs"],
        ["./t"],
      )
    },
    testMillis,
  )

  it(
    "passes each directory once, in first-seen order",
    () => {
      sentAndRun(
        TestArgumentForms.Package,
        ["unit", "t/sub/c_test.mjs", "t/a_test.mjs", "t/sub/c_test.mjs"],
        ["./t/sub", "./t"],
      )
    },
    testMillis,
  )

  it(
    "runs a files-form command with the files, as in 0.3.5",
    () => {
      sentAndRun(
        TestArgumentForms.Files,
        ["unit", "t/b_test.mjs", "t/a_test.mjs", "t/b_test.mjs"],
        ["t/b_test.mjs", "t/a_test.mjs", "t/b_test.mjs"],
      )
    },
    testMillis,
  )
})
