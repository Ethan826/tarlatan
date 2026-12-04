// `tl-test` end to end under Node (dogfood-10, plan Task 1.4): each
// outcome through src/facade/tl-test.ts with its exit code and its printed
// line, and the entry's refusals before the launch file is read. The
// launch file, the command's environment, the printed tail and a hostile
// current directory are in tl-test-launch.test.ts; TIMED OUT is in
// test/runtime/test-group.test.ts and INTERRUPTED in
// tl-test-signals.test.ts, each through the same entry.
import { describe, expect, it } from "@effect/vitest"
import { killOwnGroupByParent } from "./tl-test-harness.ts"
import { node } from "./tl-test-environment.ts"
import { runTlTest } from "./tl-test-running.ts"
import { unitCommand } from "./tl-test-fixture.ts"
import { fixtureRunning, testMillis } from "./tl-test-fixtures.ts"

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
    "does not start a command whose argv Node's spawn throws on at once, " +
      "rather than lose the holder (F4)",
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
        "tl-test unit: DID NOT START: the launch file is not a valid launch " +
          "file",
      )
      expect(run.status).toBe(5)
    },
    testMillis,
  )
})
