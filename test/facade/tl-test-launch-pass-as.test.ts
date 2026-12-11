// Dogfood-36 ruling 2: `tl-test` reads each command's form from the launch
// file, which the writer always fills (test/program/test-launch-pass-as
// .test.ts). A raw launch file whose command lacks `passAs`, or holds the
// configuration's token in place of Domain's form, is refused with the
// existing launch-decoding refusal, DID NOT START, exit 5, and the runner
// does not start. As every run of this harness, these come back DID NOT
// START inside the agent's sandbox for another reason; the owner's check
// runs them. Counterexample: a missing field read as the files form.
//
// New behavior, no base stub: at the base the launch decodes without the
// field, so the run starts and passes.
import { describe, expect, it } from "@effect/vitest"
import { existsSync } from "node:fs"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { writeLaunch } from "./tl-test-fixture.ts"
import { runTlTest } from "./tl-test-running.ts"
import { testMillis } from "./tl-test-fixtures.ts"
import { stubCommand, stubFixture } from "./tl-test-package-fixtures.ts"

/** Rewrites the fixture's launch file with its command's `passAs` as given. */
const launchWithForm = (passAs: Readonly<Record<string, unknown>>) => {
  const fixture = stubFixture(TestArgumentForms.Files)
  const command = Object.fromEntries(
    Object.entries(stubCommand(TestArgumentForms.Files)).filter(
      ([key]) => key !== "passAs",
    ),
  )
  writeLaunch(fixture.launch, {
    worktree: fixture.worktree,
    tmpDir: fixture.tmpDir,
    testCommands: [{ ...command, ...passAs }],
  })
  return fixture
}

describe("a launch file without the form (dogfood-36 ruling 2)", () => {
  it.each([
    ["without passAs", {}],
    ["with the configuration's token", { passAs: "files" }],
    ["with null", { passAs: null }],
  ])(
    "refuses one %s as not a valid launch file",
    (_, passAs) => {
      const fixture = launchWithForm(passAs)
      const run = runTlTest(fixture, ["unit", "t/a_test.mjs"])
      expect(run.lines).toEqual([
        "tl-test unit: DID NOT START: the launch file is not a valid launch " +
          "file",
      ])
      expect(run.status).toBe(5)
      expect(existsSync(`${fixture.marks}/started`)).toBe(false)
    },
    testMillis,
  )

  it(
    "runs the same launch file with the files form written",
    () => {
      const fixture = launchWithForm({ passAs: TestArgumentForms.Files })
      const run = runTlTest(fixture, ["unit", "t/a_test.mjs"])
      expect(run.status).toBe(0)
      expect(existsSync(`${fixture.marks}/started`)).toBe(true)
    },
    testMillis,
  )
})
