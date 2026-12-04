// `tl-test` end to end under Node (dogfood-10, plan Task 1.4): each
// outcome through src/facade/tl-test.ts with its exit code and its printed
// line, and the entry's refusals before the launch file is read. The
// launch file, the command's environment, the printed tail and a hostile
// current directory are in tl-test-launch.test.ts; TIMED OUT is in
// test/runtime/test-group.test.ts and INTERRUPTED in
// tl-test-signals.test.ts, each through the same entry.
import { describe, expect, it } from "@effect/vitest"
import { readFileSync, symlinkSync } from "node:fs"
import { platform } from "node:os"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import {
  type Fixture,
  killOwnGroupByParent,
  makeFixture,
  node,
  runTlTest,
  scriptOf,
  unitCommand,
  writeUnder,
} from "./tl-test-harness.ts"

/** A fixture whose one test file, `t/a.test.mjs`, has `body` after the usual imports. */
const fixtureRunning = (body: string, command = unitCommand()): Fixture =>
  makeFixture({ "t/a.test.mjs": scriptOf(body) }, [command])

/** The bound on each test here, in milliseconds. */
const testMillis = 30_000

describe("each outcome, with its exit code", () => {
  it(
    "passes a command that exits 0",
    () => {
      const run = runTlTest(fixtureRunning("process.exit(0);"), [
        "unit",
        "t/a.test.mjs",
      ])
      expect(run.last).toMatch(/^tl-test unit: PASSED in \d+\.\ds$/)
      expect(run.status).toBe(0)
    },
    testMillis,
  )

  it(
    "fails a command that exits 3",
    () => {
      const run = runTlTest(fixtureRunning("process.exit(3);"), [
        "unit",
        "t/a.test.mjs",
      ])
      expect(run.last).toMatch(/^tl-test unit: FAILED \(exit 3\) in \d+\.\ds$/)
      expect(run.status).toBe(1)
    },
    testMillis,
  )

  it(
    "fails exit 137 noting SIGKILL, and exit 1 with no note",
    () => {
      const high = runTlTest(fixtureRunning("process.exit(137);"), [
        "unit",
        "t/a.test.mjs",
      ])
      expect(high.last).toMatch(
        /^tl-test unit: FAILED \(exit 137, possibly SIGKILL\) in /,
      )
      expect(high.status).toBe(1)
      const low = runTlTest(fixtureRunning("process.exit(1);"), [
        "unit",
        "t/a.test.mjs",
      ])
      expect(low.last).toMatch(/^tl-test unit: FAILED \(exit 1\) in /)
    },
    testMillis,
  )

  it(
    "kills a command that sends itself SIGTERM, naming the signal",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `process.kill(process.pid, "SIGTERM"); setInterval(() => {}, 1000);`,
        ),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.last).toBe("tl-test unit: KILLED (signal SIGTERM)")
      expect(run.status).toBe(2)
    },
    testMillis,
  )

  it(
    "kills a command that kills its own group with SIGKILL, naming the holder",
    () => {
      const run = runTlTest(fixtureRunning(killOwnGroupByParent), [
        "unit",
        "t/a.test.mjs",
      ])
      expect(run.last).toBe(
        "tl-test unit: KILLED (the run's holder died before reporting)",
      )
      expect(run.status).toBe(2)
    },
    testMillis,
  )

  it(
    "kills a command that kills only itself with SIGKILL, naming the signal",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000);`,
        ),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.last).toBe("tl-test unit: KILLED (signal SIGKILL)")
      expect(run.status).toBe(2)
    },
    testMillis,
  )

  it(
    "does not start a command whose program does not exist",
    () => {
      const fixture = fixtureRunning(
        "",
        unitCommand({ command: ["/nonexistent/tl-test-program"] }),
      )
      const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
      expect(run.last).toMatch(
        /^tl-test unit: DID NOT START: the command could not start \(/,
      )
      expect(run.status).toBe(5)
    },
    testMillis,
  )

  it(
    "does not start a command whose argv Node's spawn throws on at once, rather than lose the holder (F4)",
    () => {
      const fixture = fixtureRunning(
        "",
        unitCommand({ command: [node.path, "a\u0000b"] }),
      )
      const run = runTlTest(fixture, ["unit", "t/a.test.mjs"])
      expect(run.last).toMatch(
        /^tl-test unit: DID NOT START: the command could not start \(/,
      )
      expect(run.status).toBe(5)
    },
    testMillis,
  )

  it(
    "does not start a launch whose command has an empty program (F4)",
    () => {
      const run = runTlTest(
        fixtureRunning("", unitCommand({ command: [""] })),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.last).toBe(
        "tl-test unit: DID NOT START: the launch file is not a valid launch file",
      )
      expect(run.status).toBe(5)
    },
    testMillis,
  )
})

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
  `try { writeSync(3, ${JSON.stringify(`${JSON.stringify({ _tag: "CommandExited", code: 0 })}\n`)}); } catch {}\n` +
  `setTimeout(() => process.exit(1), 1500);\n`

describe("the holder's channel kept from the command (R5, F4 of correction 3)", () => {
  // Linux only, as the coordinator's ruling R5 says: there the command
  // inherited the holder's fd 3. On macOS Node starts every child with
  // posix_spawn's close-on-exec default, so the command never had it and
  // this test could not fail there.
  it.skipIf(platform() !== "linux")(
    "gives the command no fd 3 to the holder's report socket, so a forged end report is not taken",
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
})

describe("refusals (exit 4)", () => {
  const fixture = () =>
    fixtureRunning("process.exit(0);", unitCommand({ maxFiles: 2 }))

  it(
    "refuses an unknown name, no files and more than maxFiles, and accepts exactly maxFiles",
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
        `tl-test unit: REFUSED: ${TestRefusalReasons.TooManyFiles}: t/c.test.mjs`,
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
        `tl-test: REFUSED: ${TestRefusalReasons.ExtraFlag}: --import=x.test.mjs`,
      )
      expect(run.status).toBe(4)
    },
    testMillis,
  )

  it(
    "refuses a path that is not plain and a link on the path, and runs test/-x.test.mjs",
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
        `tl-test unit: REFUSED: ${TestRefusalReasons.NotPlainPath}: t//real.test.mjs`,
      )
      expect(runTlTest(made, ["unit", "t/l.test.mjs"]).last).toBe(
        `tl-test unit: REFUSED: ${TestRefusalReasons.LinkOnPath}: t/l.test.mjs`,
      )
      expect(runTlTest(made, ["unit", "t/-x.test.mjs"]).status).toBe(0)
    },
    testMillis,
  )
})
