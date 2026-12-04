// `tl-test` refusals (exit 4): an unknown name, no files or too many, a flag
// after the launch path, and a path that is not plain or crosses a link; and
// the command gets no fd 3 to the holder's report socket (Linux only).
// Split from tl-test.test.ts; its full header is in tl-test.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { readFileSync, symlinkSync } from "node:fs"
import { platform } from "node:os"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import { scriptOf } from "./tl-test-harness.ts"
import { makeFixture, unitCommand, writeUnder } from "./tl-test-fixture.ts"
import { runTlTest } from "./tl-test-running.ts"
import { fixtureRunning, testMillis } from "./tl-test-fixtures.ts"

const forgedEnd = `${JSON.stringify({ _tag: "CommandExited", code: 0 })}\n`

/**
 * A command that records what its fd 3 is (`socket`, `other` or `closed`)
 * in `marker`, writes a forged end report, exit 0, to fd 3, and then
 * exits 1 itself.
 */
const forgingReport = (marker: string) =>
  `import { fstatSync, writeSync } from "node:fs";\n` +
  `let kind = "closed";\n` +
  `try { kind = fstatSync(3).isSocket() ? "socket" : "other"; } catch {}\n` +
  `writeFileSync(${JSON.stringify(marker)}, kind);\n` +
  `try { writeSync(3, ${JSON.stringify(forgedEnd)}` +
  `); } catch {}\n` +
  `setTimeout(() => process.exit(1), 1500);\n`

describe(
  "the holder's channel kept from the command (R5, F4 of correction " + "3)",
  () => {
    // Linux only, as the coordinator's ruling R5 says: there the command
    // inherited the holder's fd 3. On macOS Node starts every child with
    // posix_spawn's close-on-exec default, so the command never had it and
    // this test could not fail there.
    it.skipIf(platform() !== "linux")(
      "gives the command no fd 3 to the holder's report socket, so a forged " +
        "end report is not taken",
      () => {
        const fixture = fixtureRunning("")
        const marker = `${fixture.marks}/fd-3`
        writeUnder(
          fixture.worktree,
          "t/a.test.mjs",
          scriptOf(forgingReport(marker)),
        )
        const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
        expect(readFileSync(marker, "utf8")).not.toBe("socket")
        expect(run.last).toMatch(/^tl-test unit: FAILED \(exit 1\) in /)
        expect(run.status).toBe(1)
      },
      testMillis,
    )
  },
)

describe("refusals (exit 4)", () => {
  const fixture = () =>
    fixtureRunning("process.exit(0);", unitCommand({ maxFiles: 2 }))

  it(
    "refuses an unknown name, no files and more than maxFiles, and accepts " +
      "exactly maxFiles",
    () => {
      const made = fixture()
      writeUnder(made.worktree, "t/b.test.mjs", "")
      writeUnder(made.worktree, "t/c.test.mjs", "")
      expect(runTlTest(made, ["other", "t/a.test.mjs"]).last).toBe(
        `tl-test other: REFUSED: ${TestRefusalReasons.UnknownCommand}: other`,
      )
      expect(runTlTest(made, ["unit"]).last).toBe(
        `tl-test unit: REFUSED: ${TestRefusalReasons.NoFiles}`,
      )
      const tooMany = runTlTest(made, [
        "unit",
        "t/a.test.mjs",
        "t/b.test.mjs",
        "t/c.test.mjs",
      ])
      expect(tooMany.last).toBe(
        `tl-test unit: REFUSED: ${TestRefusalReasons.TooManyFiles}: ` +
          `t/c.test.mjs`,
      )
      expect(tooMany.status).toBe(4)
      const exactly = runTlTest(made, ["unit", "t/a.test.mjs", "t/b.test.mjs"])
      expect(exactly.status).toBe(0)
    },
    testMillis,
  )

  it(
    "refuses no arguments at all",
    () => {
      const run = runTlTest(fixture(), [])
      expect(run.last).toBe(
        `tl-test: REFUSED: ${TestRefusalReasons.NoArguments}`,
      )
      expect(run.status).toBe(4)
    },
    testMillis,
  )

  it(
    "refuses a flag after the launch path before reading the launch file",
    () => {
      const missing = { ...fixture(), launch: "/nonexistent/launch.json" }
      const run = runTlTest(missing, ["unit", "--import=x.test.mjs"])
      expect(run.last).toBe(
        `tl-test: REFUSED: ${TestRefusalReasons.ExtraFlag}: ` +
          `--import=x.test.mjs`,
      )
      expect(run.status).toBe(4)
    },
    testMillis,
  )

  it(
    "refuses a path that is not plain and a link on the path, and runs " +
      "test/-x.test.mjs",
    () => {
      const made = makeFixture(
        {
          "t/-x.test.mjs": scriptOf("process.exit(0);"),
          "t/real.test.mjs": "",
        },
        [unitCommand({ files: ["t/**/*.test.mjs"] })],
      )
      symlinkSync(
        `${made.worktree}/t/real.test.mjs`,
        `${made.worktree}/t/l.test.mjs`,
      )
      expect(runTlTest(made, ["unit", "t//real.test.mjs"]).last).toBe(
        `tl-test unit: REFUSED: ${TestRefusalReasons.NotPlainPath}: ` +
          `t//real.test.mjs`,
      )
      expect(runTlTest(made, ["unit", "t/l.test.mjs"]).last).toBe(
        `tl-test unit: REFUSED: ${TestRefusalReasons.LinkOnPath}: t/l.test.mjs`,
      )
      expect(runTlTest(made, ["unit", "t/-x.test.mjs"]).status).toBe(0)
    },
    testMillis,
  )
})
