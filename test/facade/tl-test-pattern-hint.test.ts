// Dogfood-32 ruling 3, through `tl-test`'s CLI: a `no-pattern-match`
// refusal prints exactly one line before its result line, naming every
// pattern of the selected command and no other command's; the result line
// is unchanged and last, exit 4. A `not-plain-path` refusal, decided after
// the command is loaded, and an `extra-flag` refusal, decided before the
// launch file is read, print their result line alone. As every run of
// this harness, these come back DID NOT START inside the agent's sandbox;
// the owner's check runs them. Counterexamples: the hint after the result
// line; a hint on every refusal; another command's patterns.
//
// New behavior, no base stub: at the base the `no-pattern-match` run
// prints its result line alone, so it fails at the line count. The other
// two cases are regression guards and pass there.
import { describe, expect, it } from "@effect/vitest"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import { scriptOf } from "./tl-test-harness.ts"
import { makeFixture, unitCommand } from "./tl-test-fixture.ts"
import { runTlTest } from "./tl-test-running.ts"
import { testMillis } from "./tl-test-fixtures.ts"

/** The selected command's patterns. */
const unitPatterns = ["t/*.test.mjs", "u/**/*.test.mjs"]

/** Another command's pattern, which no hint for `unit` may name. */
const otherPattern = "o/*.mjs"

/** A fixture with `unit` first and another command after it. */
const twoCommands = () =>
  makeFixture({ "t/a.test.mjs": scriptOf("process.exit(0);") }, [
    unitCommand({ files: unitPatterns }),
    unitCommand({ name: "other", files: [otherPattern] }),
  ])

describe("the patterns named on a no-pattern-match refusal (ruling 3)", () => {
  it(
    "prints one line naming every pattern of the command, then the result",
    () => {
      const run = runTlTest(twoCommands(), ["unit", "x/a.test.mjs"])
      expect(run.status).toBe(4)
      expect(run.last).toBe(
        `tl-test unit: REFUSED: ${TestRefusalReasons.NoPatternMatch}: ` +
          "x/a.test.mjs",
      )
      expect(run.lines).toHaveLength(2)
      const [hint] = run.lines
      unitPatterns.forEach((pattern) => {
        expect(hint).toContain(pattern)
      })
      expect(hint).not.toContain(otherPattern)
      expect(hint).not.toContain("REFUSED")
    },
    testMillis,
  )

  it(
    "names the other command's patterns when that command is selected",
    () => {
      const run = runTlTest(twoCommands(), ["other", "t/a.test.mjs"])
      expect(run.status).toBe(4)
      expect(run.lines).toHaveLength(2)
      expect(run.lines[0]).toContain(otherPattern)
      unitPatterns.forEach((pattern) => {
        expect(run.lines[0]).not.toContain(pattern)
      })
    },
    testMillis,
  )

  it(
    "prints no such line for not-plain-path, after the command is loaded",
    () => {
      const run = runTlTest(twoCommands(), ["unit", "t//a.test.mjs"])
      expect(run.status).toBe(4)
      expect(run.lines).toEqual([
        `tl-test unit: REFUSED: ${TestRefusalReasons.NotPlainPath}: ` +
          "t//a.test.mjs",
      ])
    },
    testMillis,
  )

  it(
    "prints no such line for extra-flag, before the launch file is read",
    () => {
      const run = runTlTest(twoCommands(), ["unit", "--run=x"])
      expect(run.status).toBe(4)
      expect(run.lines).toEqual([
        `tl-test: REFUSED: ${TestRefusalReasons.ExtraFlag}: --run=x`,
      ])
    },
    testMillis,
  )
})
